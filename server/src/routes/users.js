import { Router } from 'express';
import { z } from 'zod';
import { db, plain } from '../db.js';
import { wrap, badRequest, conflict, notFound } from '../lib/errors.js';
import { hash, requireRole } from '../auth.js';
import { parse } from './master.js';

const router = Router();

/**
 * Portal access. Separate from the employee directory on purpose: most staff
 * appear in the directory as custodians and never need to sign in, and the few
 * who do sign in are managed here where the permission level is the point.
 *
 * Every route on this file is administrator only.
 */
router.use(requireRole('ADMIN'));

const USER_SELECT = {
    id: true,
    name: true,
    email: true,
    role: true,
    active: true,
    createdAt: true,
    employee: { select: { id: true, name: true, designation: true, dept: true } },
    businesses: { select: { id: true, name: true, short: true } },
};

/* -------------------------------------------------------------------------- */
/* List                                                                        */
/* -------------------------------------------------------------------------- */
router.get('/', wrap(async (req, res) => {
    const rows = await db.user.findMany({
        orderBy: [{ active: 'desc' }, { name: 'asc' }],
        select: USER_SELECT,
    });

    // The password hash is never selected, so it cannot leak through this route.
    res.json(rows.map((u) => ({
        ...plain(u),
        isSelf: u.id === req.user.id,
        linkedTo: u.employee ? `${u.employee.name} · ${u.employee.designation}` : null,
        businessIds: u.businesses.map((b) => b.id),
        businessLabel: u.businesses.length ? u.businesses.map((b) => b.short).join(', ') : 'All businesses',
    })));
}));

/* -------------------------------------------------------------------------- */
/* Create                                                                      */
/* -------------------------------------------------------------------------- */
const createSchema = z.object({
    name: z.string().trim().min(2, 'Enter the name this account belongs to.'),
    email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
    password: z.string().min(8, 'Use at least 8 characters.'),
    role: z.enum(['ADMIN', 'CONTROLLER', 'VIEWER'], { message: 'Choose what they are allowed to do.' }),
    employeeId: z.string().uuid().optional().or(z.literal('')),
    businessIds: z.array(z.string().uuid()).optional().default([]),
});

router.post('/', wrap(async (req, res) => {
    const data = parse(createSchema, req.body);

    const taken = await db.user.findUnique({ where: { email: data.email } });
    if (taken) throw conflict('That email already has an account.', { email: 'Another account already uses this address.' });

    if (data.employeeId) {
        const employee = await db.employee.findUnique({
            where: { id: data.employeeId },
            include: { user: true },
        });
        if (!employee) throw badRequest('Check the highlighted fields.', { employeeId: 'That employee no longer exists.' });
        if (!employee.active) throw badRequest('Check the highlighted fields.', { employeeId: 'That employee is deactivated.' });
        if (employee.user) {
            throw conflict('That employee already has an account.', {
                employeeId: `Already signs in as ${employee.user.email}.`,
            });
        }
    }

    const user = await db.user.create({
        data: {
            name: data.name,
            email: data.email,
            password: await hash(data.password),
            role: data.role,
            employeeId: data.employeeId || null,
            businesses: data.businessIds.length
                ? { connect: data.businessIds.map((id) => ({ id })) }
                : undefined,
        },
        select: USER_SELECT,
    });

    res.status(201).json(plain(user));
}));

/* -------------------------------------------------------------------------- */
/* Reset password / change role                                                */
/* -------------------------------------------------------------------------- */
const updateSchema = z.object({
    password: z.string().min(8, 'Use at least 8 characters.').optional().or(z.literal('')),
    role: z.enum(['ADMIN', 'CONTROLLER', 'VIEWER']).optional(),
    name: z.string().trim().min(2, 'Enter a name.').optional(),
    businessIds: z.array(z.string().uuid()).optional(),
});

router.patch('/:id', wrap(async (req, res) => {
    const data = parse(updateSchema, req.body);

    const existing = await db.user.findUnique({ where: { id: req.params.id } });
    if (!existing) throw notFound('Account');

    // Locking yourself out of the only screen that can unlock you is a bad day.
    if (existing.id === req.user.id && data.role && data.role !== 'ADMIN') {
        throw badRequest('You cannot lower your own permission level. Ask another administrator.', {
            role: 'This is your own account.',
        });
    }

    if (data.role && data.role !== 'ADMIN' && existing.role === 'ADMIN') {
        const admins = await db.user.count({ where: { role: 'ADMIN', active: true } });
        if (admins <= 1) {
            throw badRequest('This is the last administrator. Promote someone else first.', {
                role: 'The system needs at least one administrator.',
            });
        }
    }

    const user = await db.user.update({
        where: { id: req.params.id },
        data: {
            ...(data.name ? { name: data.name } : {}),
            ...(data.role ? { role: data.role } : {}),
            ...(data.password ? { password: await hash(data.password) } : {}),
            // `set` rather than `connect`, so emptying the list is possible and
            // puts the account back on every company.
            ...(data.businessIds ? { businesses: { set: data.businessIds.map((id) => ({ id })) } } : {}),
        },
        select: USER_SELECT,
    });

    res.json(plain(user));
}));

/* -------------------------------------------------------------------------- */
/* Suspend / restore                                                           */
/* -------------------------------------------------------------------------- */
router.delete('/:id', wrap(async (req, res) => {
    const existing = await db.user.findUnique({ where: { id: req.params.id } });
    if (!existing) throw notFound('Account');

    if (existing.id === req.user.id) {
        throw badRequest('You cannot suspend your own account. Ask another administrator.');
    }

    if (existing.role === 'ADMIN') {
        const admins = await db.user.count({ where: { role: 'ADMIN', active: true } });
        if (admins <= 1) throw badRequest('This is the last administrator. Promote someone else first.');
    }

    // Suspended, not deleted, so the audit trail keeps pointing at a real name.
    await db.user.update({ where: { id: req.params.id }, data: { active: false } });
    res.status(204).end();
}));

router.delete('/:id/permanent', wrap(async (req, res) => {
    await db.$transaction(async (tx) => {
        const existing = await tx.user.findUnique({ where: { id: req.params.id } });
        if (!existing) throw notFound('Account');

        if (existing.id === req.user.id) {
            throw badRequest('You cannot permanently delete your own account. Ask another administrator.');
        }

        if (existing.role === 'ADMIN' && existing.active) {
            const admins = await tx.user.count({ where: { role: 'ADMIN', active: true } });
            if (admins <= 1) {
                throw badRequest('You cannot delete the last active administrator. Promote someone else first.');
            }
        }

        await tx.user.delete({ where: { id: req.params.id } });
    });

    res.status(204).end();
}));

router.post('/:id/restore', wrap(async (req, res) => {
    const user = await db.user
        .update({ where: { id: req.params.id }, data: { active: true }, select: USER_SELECT })
        .catch(() => null);
    if (!user) throw notFound('Account');
    res.json(plain(user));
}));

export default router;