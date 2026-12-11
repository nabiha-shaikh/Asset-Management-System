import { Router } from 'express';
import { z } from 'zod';
import { db, plain } from '../db.js';
import { wrap, badRequest, conflict, notFound } from '../lib/errors.js';
import { depreciation } from '../lib/depreciation.js';
import { requireRole } from '../auth.js';
import { removeOrDeactivate } from '../lib/retire.js';
import { forceRemove } from '../lib/forceRemove.js';
import { allowedIds, assertAllowed, isUnrestricted, scopeWhere } from '../lib/scope.js';

const router = Router();

/** Turns a zod failure into the { field: message } shape the forms expect. */
function parse(schema, body) {
  const result = schema.safeParse(body);
  if (result.success) return result.data;
  const fields = {};
  for (const issue of result.error.issues) fields[issue.path.join('.')] = issue.message;
  throw badRequest('Check the highlighted fields.', fields);
}

/* -------------------------------------------------------------------------- */
/* Businesses                                                                  */
/* -------------------------------------------------------------------------- */
router.get('/businesses', wrap(async (req, res) => {
  const ids = allowedIds(req);
  const rows = await db.business.findMany({
    where: { active: true, ...(ids ? { id: { in: ids } } : {}) },
    orderBy: { name: 'asc' },
    include: { _count: { select: { assets: true, stations: true, authorities: true } } },
  });

  res.json(rows.map((b) => ({
    ...plain({ ...b, _count: undefined }),
    assetCount: b._count.assets,
    stationCount: b._count.stations,
    authorityCount: b._count.authorities,
  })));
}));

/**
 * A logo arrives as a data URL, already scaled down by the browser. Only the
 * three raster types the canvas produces are accepted, and the length is capped
 * so a stray full-size photo cannot bloat every response that lists businesses.
 */
const logoField = z.string().trim()
  .max(400000, 'That image is too large. Choose a smaller one.')
  .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, 'Upload a PNG, JPG or WEBP image.')
  .optional().or(z.literal(''));

const businessSchema = z.object({
  code: z.string().trim().min(2, 'Enter a code.').max(12).toUpperCase(),
  short: z.string().trim().regex(/^[A-Z0-9]{2,8}$/i, 'Use 2 to 8 letters or digits.').toUpperCase(),
  name: z.string().trim().min(2, 'Enter a name.'),
  logo: logoField,
});

router.post('/businesses', requireRole('ADMIN'), wrap(async (req, res) => {
  const data = parse(businessSchema, req.body);
  const clash = await db.business.findUnique({ where: { code: data.code } });
  if (clash) throw conflict('That business code is already in use.', { code: 'Already taken.' });

  // An administrator whose account is tied to particular companies would
  // otherwise create one and immediately lose sight of it, because the listing
  // only returns companies the account is assigned to. Whoever creates a
  // company is attached to it.
  const created = await db.business.create({
    data: {
      ...data,
      logo: data.logo || null,
      ...(isUnrestricted(req) ? {} : { users: { connect: { id: req.user.id } } }),
    },
  });
  res.status(201).json(plain(created));
}));

const businessPatchSchema = z.object({
  name: z.string().trim().min(2, 'Enter a name.').optional(),
  short: z.string().trim().regex(/^[A-Za-z0-9]{2,8}$/, 'Use 2 to 8 letters or digits.').toUpperCase().optional(),
  logo: logoField,
});

router.patch('/businesses/:id', requireRole('ADMIN'), wrap(async (req, res) => {
  const data = parse(businessPatchSchema, req.body);

  const existing = await db.business.findUnique({
    where: { id: req.params.id },
    include: { _count: { select: { assets: true } } },
  });
  if (!existing) throw notFound('Business');

  // The short code is baked into every asset code already issued, so it can only
  // change while this company's register is still empty. The display name and the
  // logo are free to change at any time, because nothing depends on them.
  if (data.short && data.short !== existing.short && existing._count.assets > 0) {
    throw badRequest('Check the highlighted fields.', {
      short: `${existing._count.assets} asset code(s) already start with ${existing.short}. Renaming it would orphan them.`,
    });
  }

  if (data.short && data.short !== existing.short) {
    const taken = await db.business.findFirst({ where: { short: data.short, NOT: { id: existing.id } } });
    if (taken) throw conflict('That short code is in use.', { short: `${taken.name} already uses it.` });
  }

  // An empty string means "clear it", which has to reach the column as null.
  const update = { ...data };
  if (update.logo !== undefined) update.logo = update.logo || null;

  res.json(plain(await db.business.update({ where: { id: req.params.id }, data: update })));
}));

router.delete('/businesses/:id', requireRole('ADMIN'), wrap(async (req, res) => {
  if (req.query.force === '1') return res.json(await forceRemove('business', req.params.id));

  const counts = await db.business.findUnique({
    where: { id: req.params.id },
    include: { _count: { select: { assets: true, stations: true, authorities: true } } },
  });
  if (!counts) throw notFound('Business');

  const result = await removeOrDeactivate('business', req.params.id, {
    label: 'Business',
    guards: [
      { count: counts._count.assets, label: 'asset' },
      { count: counts._count.stations, label: 'station' },
      { count: counts._count.authorities, label: 'authority' },
    ],
  });
  res.json(result);
}));

/* -------------------------------------------------------------------------- */
/* Asset types                                                                 */
/* -------------------------------------------------------------------------- */
router.get('/asset-types', wrap(async (req, res) => {
  const rows = await db.assetType.findMany({
    where: { active: true },
    orderBy: { name: 'asc' },
    include: { _count: { select: { assets: true } } },
  });
  // gross cost per category, so the master-data table can show it without a second call
  const assets = await db.asset.findMany({ select: { assetTypeId: true, cost: true } });
  const cost = {};
  for (const a of assets) cost[a.assetTypeId] = (cost[a.assetTypeId] || 0) + Number(a.cost);

  res.json(rows.map((t) => ({
    ...plain(t),
    assetCount: t._count.assets,
    grossCost: cost[t.id] || 0,
    _count: undefined,
  })));
}));

const PREFIX_MSG = 'Write the type and the business, e.g. LAP-XG or LAP-HOO.';

const assetTypeSchema = z.object({
  code: z.string().trim().regex(/^[A-Za-z]{2,4}-[A-Za-z0-9]{2,8}$/, PREFIX_MSG).toUpperCase(),
  name: z.string().trim().min(2, 'Enter a category name.'),
  // No longer asked for on the form. Each asset still carries its own rate.
  depRate: z.coerce.number().min(0).max(100).optional(),
});

const assetTypeIdsSchema = z.array(z.string().uuid()).min(1).max(100)
  .refine((ids) => new Set(ids).size === ids.length, 'Choose each category once.');

async function loadAssetTypesForAction(req, ids) {
  const types = await db.assetType.findMany({ where: { id: { in: [...new Set(ids)] } } });
  if (types.length !== new Set(ids).size) throw notFound('Asset type');

  const businessShorts = [...new Set(types.map((type) => type.code.slice(type.code.lastIndexOf('-') + 1)))];
  const businesses = await db.business.findMany({
    where: { short: { in: businessShorts } },
    select: { id: true, short: true },
  });
  const businessByShort = new Map(businesses.map((business) => [business.short, business]));

  for (const type of types) {
    const short = type.code.slice(type.code.lastIndexOf('-') + 1);
    const business = businessByShort.get(short);
    if (!business) throw notFound('Business');
    assertAllowed(req, business.id);
  }

  return types;
}

/** The part after the dash must be the code prefix of a business on file. */
async function assertPrefixBusiness(code) {
  const owner = code.slice(code.lastIndexOf('-') + 1);
  const biz = await db.business.findFirst({ where: { short: owner, active: true } });
  if (biz) return;
  const all = await db.business.findMany({ where: { active: true }, select: { short: true }, orderBy: { name: 'asc' } });
  const list = all.map((b) => `-${b.short}`).join(' or ') || 'a business code';
  throw badRequest('Check the highlighted fields.', {
    code: `${owner} is not a business. End the prefix with ${list}.`,
  });
}

router.post('/asset-types', requireRole('ADMIN', 'CONTROLLER'), wrap(async (req, res) => {
  const data = parse(assetTypeSchema, req.body);
  await assertPrefixBusiness(data.code);
  if (data.depRate === undefined) data.depRate = 0;

  const existing = await db.assetType.findUnique({ where: { code: data.code } });
  if (existing) {
    if (existing.active) {
      throw conflict('That prefix is already taken.', { code: 'That prefix is already taken.' });
    }

    const restored = await db.assetType.update({
      where: { id: existing.id },
      data: { ...data, active: true },
    });
    return res.json({ ...plain(restored), reactivated: true });
  }

  res.status(201).json(plain(await db.assetType.create({ data })));
}));

router.patch('/asset-types/rename', requireRole('ADMIN', 'CONTROLLER'), wrap(async (req, res) => {
  const data = parse(z.object({
    assetTypeIds: assetTypeIdsSchema,
    name: z.string().trim().min(2, 'Enter a category name.'),
  }), req.body);
  const types = await loadAssetTypesForAction(req, data.assetTypeIds);
  if (types.some((type) => !type.active)) throw notFound('Asset type');

  const result = await db.assetType.updateMany({
    where: { id: { in: data.assetTypeIds }, active: true },
    data: { name: data.name },
  });
  res.json({ updated: result.count });
}));

router.post('/asset-types/move-assets', requireRole('ADMIN', 'CONTROLLER'), wrap(async (req, res) => {
  const moveSchema = z.object({
    moves: z.array(z.object({
      sourceTypeId: z.string().uuid(),
      targetTypeId: z.string().uuid(),
    })).min(1).max(100)
      .refine((moves) => new Set(moves.map((move) => move.sourceTypeId)).size === moves.length, 'Choose each source category once.'),
  });
  const { moves } = parse(moveSchema, req.body);
  const types = await loadAssetTypesForAction(req, moves.flatMap((move) => [move.sourceTypeId, move.targetTypeId]));
  const typeById = new Map(types.map((type) => [type.id, type]));

  for (const move of moves) {
    const source = typeById.get(move.sourceTypeId);
    const target = typeById.get(move.targetTypeId);
    const sourceBusiness = source.code.slice(source.code.lastIndexOf('-') + 1);
    const targetBusiness = target.code.slice(target.code.lastIndexOf('-') + 1);
    if (!source.active || !target.active) throw notFound('Asset type');
    if (source.id === target.id || source.name.trim().toLowerCase() === target.name.trim().toLowerCase()) {
      throw badRequest('Choose a different category for the assets.');
    }
    if (sourceBusiness !== targetBusiness) {
      throw badRequest('Assets can only be moved to a category for the same business.');
    }
  }

  const moved = await db.$transaction(async (tx) => {
    let count = 0;
    for (const move of moves) {
      const result = await tx.asset.updateMany({
        where: { assetTypeId: move.sourceTypeId },
        data: { assetTypeId: move.targetTypeId },
      });
      count += result.count;
    }
    return count;
  });

  res.json({ moved });
}));

router.post('/asset-types/delete-empty', requireRole('ADMIN'), wrap(async (req, res) => {
  const { assetTypeIds } = parse(z.object({ assetTypeIds: assetTypeIdsSchema }), req.body);
  const types = await loadAssetTypesForAction(req, assetTypeIds);
  if (types.some((type) => !type.active)) throw notFound('Asset type');

  const deleted = await db.$transaction(async (tx) => {
    const referenced = await tx.asset.findFirst({
      where: { assetTypeId: { in: assetTypeIds } },
      select: { id: true },
    });
    if (referenced) throw badRequest('Move all assets to another category before deleting this category.');

    return tx.assetType.deleteMany({ where: { id: { in: assetTypeIds }, active: true } });
  });

  res.json({ deleted: deleted.count });
}));

router.patch('/asset-types/:id', requireRole('ADMIN', 'CONTROLLER'), wrap(async (req, res) => {
  const data = parse(assetTypeSchema.partial(), req.body);

  const existing = await db.assetType.findUnique({
    where: { id: req.params.id },
    include: { _count: { select: { assets: true } } },
  });
  if (!existing) throw notFound('Asset type');

  // The prefix is the first block of every code this category has issued, so it
  // can only change while no asset carries it yet.
  if (data.code && data.code !== existing.code) {
    if (existing._count.assets > 0) {
      throw badRequest('Check the highlighted fields.', {
        code: `${existing._count.assets} asset code(s) already start with ${existing.code}. Renaming it would orphan them.`,
      });
    }
    const taken = await db.assetType.findUnique({ where: { code: data.code } });
    if (taken) throw conflict('That prefix is already taken.', { code: 'That prefix is already taken.' });
    await assertPrefixBusiness(data.code);
  }

  // Changing the default rate never rewrites assets already registered. Each
  // asset keeps the rate it was saved with.
  const row = await db.assetType.update({ where: { id: req.params.id }, data });
  res.json(plain(row));
}));

router.delete('/asset-types/:id', requireRole('ADMIN'), wrap(async (req, res) => {
  if (req.query.force === '1') return res.json(await forceRemove('assetType', req.params.id));

  const counts = await db.assetType.findUnique({
    where: { id: req.params.id },
    include: { _count: { select: { assets: true } } },
  });
  if (!counts) throw notFound('Asset type');

  res.json(await removeOrDeactivate('assetType', req.params.id, {
    label: 'Asset type',
    guards: [{ count: counts._count.assets, label: 'asset' }],
  }));
}));

/* -------------------------------------------------------------------------- */
/* Authorities                                                                 */
/* -------------------------------------------------------------------------- */
router.get('/authorities', wrap(async (req, res) => {
  const where = { active: true, ...scopeWhere(req) };

  const rows = await db.authority.findMany({
    where,
    orderBy: { name: 'asc' },
    include: {
      business: { select: { id: true, name: true, short: true } },
      _count: { select: { assets: true, activities: true, movements: true, disposals: true } },
    },
  });

  res.json(rows.map((a) => ({
    ...plain(a),
    approvals: a._count.assets + a._count.activities + a._count.movements + a._count.disposals,
    _count: undefined,
  })));
}));

const authoritySchema = z.object({
  name: z.string().trim().min(2, 'Enter the full name.'),
  title: z.string().trim().min(2, 'Enter a designation.'),
  businessId: z.string().uuid('Select a business.'),
});

router.post('/authorities', requireRole('ADMIN', 'CONTROLLER'), wrap(async (req, res) => {
  const data = parse(authoritySchema, req.body);
  assertAllowed(req, data.businessId);
  res.status(201).json(plain(await db.authority.create({ data, include: { business: true } })));
}));

router.patch('/authorities/:id', requireRole('ADMIN', 'CONTROLLER'), wrap(async (req, res) => {
  const data = parse(authoritySchema.partial(), req.body);
  if (data.businessId) assertAllowed(req, data.businessId);
  const row = await db.authority
    .update({ where: { id: req.params.id }, data, include: { business: true } })
    .catch(() => null);
  if (!row) throw notFound('Authority');
  res.json(plain(row));
}));

/** Deleted if never used, otherwise retired so past approvals keep their name. */
router.delete('/authorities/:id', requireRole('ADMIN'), wrap(async (req, res) => {
  if (req.query.force === '1') return res.json(await forceRemove('authority', req.params.id));

  const counts = await db.authority.findUnique({
    where: { id: req.params.id },
    include: { _count: { select: { assets: true, activities: true, movements: true, disposals: true } } },
  });
  if (!counts) throw notFound('Authority');

  res.json(await removeOrDeactivate('authority', req.params.id, {
    label: 'Authority',
    guards: [
      { count: counts._count.assets, label: 'registration' },
      { count: counts._count.activities, label: 'activity' },
      { count: counts._count.movements, label: 'movement' },
      { count: counts._count.disposals, label: 'disposal' },
    ],
  }));
}));

/* -------------------------------------------------------------------------- */
/* Vendors                                                                     */
/* -------------------------------------------------------------------------- */
router.get('/vendors', wrap(async (req, res) => {
  const rows = await db.vendor.findMany({
    where: { active: true },
    orderBy: { name: 'asc' },
    include: {
      assets: { select: { cost: true } },
      activities: { select: { cost: true } },
    },
  });

  res.json(rows.map((v) => {
    const capital = v.assets.reduce((s, a) => s + Number(a.cost), 0);
    const service = v.activities.reduce((s, a) => s + Number(a.cost), 0);
    return {
      ...plain({ ...v, assets: undefined, activities: undefined }),
      assetCount: v.assets.length,
      jobCount: v.activities.length,
      capitalSpend: capital,
      serviceSpend: service,
      totalSpend: capital + service,
    };
  }));
}));

const vendorSchema = z.object({
  name: z.string().trim().min(2, 'Enter the registered business name.'),
  contact: z.string().trim().min(5, 'Enter a phone number or email.'),
  description: z.string().trim().optional().or(z.literal('')),
  ntn: z.string().trim().regex(/^\d{6,8}-?\d?$/, 'Format looks off. Expected something like 3827461-5.')
    .optional().or(z.literal('')),
  address: z.string().trim().optional().or(z.literal('')),
});

router.post('/vendors', requireRole('ADMIN', 'CONTROLLER'), wrap(async (req, res) => {
  const data = parse(vendorSchema, req.body);
  res.status(201).json(plain(await db.vendor.create({ data })));
}));

router.patch('/vendors/:id', requireRole('ADMIN', 'CONTROLLER'), wrap(async (req, res) => {
  const data = parse(vendorSchema.partial(), req.body);
  const row = await db.vendor.update({ where: { id: req.params.id }, data }).catch(() => null);
  if (!row) throw notFound('Vendor');
  res.json(plain(row));
}));

router.delete('/vendors/:id', requireRole('ADMIN'), wrap(async (req, res) => {
  if (req.query.force === '1') return res.json(await forceRemove('vendor', req.params.id));

  const counts = await db.vendor.findUnique({
    where: { id: req.params.id },
    include: { _count: { select: { assets: true, activities: true } } },
  });
  if (!counts) throw notFound('Vendor');

  res.json(await removeOrDeactivate('vendor', req.params.id, {
    label: 'Vendor',
    guards: [
      { count: counts._count.assets, label: 'asset' },
      { count: counts._count.activities, label: 'service record' },
    ],
  }));
}));

/* -------------------------------------------------------------------------- */
/* Stations                                                                    */
/* -------------------------------------------------------------------------- */
router.get('/stations', wrap(async (req, res) => {
  const where = { active: true, ...scopeWhere(req) };

  const rows = await db.station.findMany({
    where,
    orderBy: { name: 'asc' },
    include: {
      business: { select: { id: true, name: true, short: true } },
      assetsHere: { select: { cost: true, depRate: true, procurementDate: true, salvageValue: true, active: true } },
      _count: { select: { movementsTo: true } },
    },
  });

  res.json(rows.map((s) => ({
    ...plain({ ...s, assetsHere: undefined, _count: undefined }),
    assetCount: s.assetsHere.length,
    liveCount: s.assetsHere.filter((a) => a.active).length,
    movesIn: s._count.movementsTo,
    grossCost: s.assetsHere.reduce((x, a) => x + Number(a.cost), 0),
    nbv: s.assetsHere.reduce(
      (x, a) => x + depreciation(a.cost, a.depRate, a.procurementDate, new Date(), a.salvageValue).nbv, 0),
  })));
}));

const stationSchema = z.object({
  name: z.string().trim().min(2, 'Enter a station name.'),
  city: z.string().trim().min(2, 'Enter a city.'),
  type: z.enum(['OFFICE', 'OPERATIONS', 'WAREHOUSE', 'STORE', 'SITE'], { message: 'Select a site type.' }),
  businessId: z.string().uuid('Select a business.'),
  address: z.string().trim().optional().or(z.literal('')),
});

router.post('/stations', requireRole('ADMIN', 'CONTROLLER'), wrap(async (req, res) => {
  const data = parse(stationSchema, req.body);
  assertAllowed(req, data.businessId);
  res.status(201).json(plain(await db.station.create({ data, include: { business: true } })));
}));

router.patch('/stations/:id', requireRole('ADMIN', 'CONTROLLER'), wrap(async (req, res) => {
  const data = parse(stationSchema.partial(), req.body);
  if (data.businessId) assertAllowed(req, data.businessId);
  const row = await db.station
    .update({ where: { id: req.params.id }, data, include: { business: true } })
    .catch(() => null);
  if (!row) throw notFound('Station');
  res.json(plain(row));
}));

router.delete('/stations/:id', requireRole('ADMIN'), wrap(async (req, res) => {
  if (req.query.force === '1') return res.json(await forceRemove('station', req.params.id));

  const station = await db.station.findUnique({
    where: { id: req.params.id },
    include: {
      _count: { select: { assetsHere: true, assetsPrevious: true, movementsFrom: true, movementsTo: true } },
    },
  });
  if (!station) throw notFound('Station');

  res.json(await removeOrDeactivate('station', req.params.id, {
    label: 'Station',
    // Assets sitting here right now would be left with no location at all, so
    // this one is refused rather than deactivated.
    blockers: [{
      count: station._count.assetsHere,
      message: `${station._count.assetsHere} asset(s) are currently held here. Move them to another station first.`,
    }],
    guards: [
      { count: station._count.assetsPrevious, label: 'previous-location record' },
      { count: station._count.movementsFrom + station._count.movementsTo, label: 'movement' },
    ],
  }));
}));

/* -------------------------------------------------------------------------- */
/* Employees                                                                   */
/* -------------------------------------------------------------------------- */
router.get('/employees', wrap(async (req, res) => {
  const rows = await db.employee.findMany({
    where: { active: true },
    orderBy: { name: 'asc' },
    include: {
      custodyOf: { select: { active: true, cost: true } },
      user: { select: { email: true, role: true, active: true } },
      _count: { select: { arranged: true, movedFrom: true, movedTo: true } },
    },
  });

  res.json(rows.map((e) => ({
    ...plain({ ...e, custodyOf: undefined, _count: undefined, user: undefined }),
    // How many assets this person is answerable for. Shown on the directory so
    // nobody is deactivated while still holding equipment.
    assetCount: e.custodyOf.length,
    liveAssetCount: e.custodyOf.filter((a) => a.active).length,
    custodyValue: e.custodyOf.filter((a) => a.active).reduce((s, a) => s + Number(a.cost), 0),
    jobsArranged: e._count.arranged,
    movementCount: e._count.movedFrom + e._count.movedTo,
    hasUserAccount: Boolean(e.user),
    // Read only here. Portal access is granted and revoked on the Users screen.
    hasPortalAccess: Boolean(e.user && e.user.active),
  })));
}));

const EMPLOYEE_CODE_FORMAT = /^EMP-\d{3}$/i;
const EMPLOYEE_CODE_MESSAGE = 'Use format EMP-013 (EMP- followed by 3 digits).';
const employeeCodeSchema = z.string().trim()
  .regex(EMPLOYEE_CODE_FORMAT, EMPLOYEE_CODE_MESSAGE)
  .transform((code) => code.toUpperCase())
  .optional()
  .or(z.literal(''));

const employeeSchema = z.object({
  empCode: employeeCodeSchema,
  name: z.string().trim().min(2, 'Enter the full name.'),
  designation: z.string().trim().min(2, 'Enter a job title.'),
  dept: z.string().trim().min(2, 'Enter a department.'),
  email: z.string().trim().toLowerCase().email('Enter a valid email address.').optional().or(z.literal('')),
});

const employeePatchSchema = employeeSchema.partial();

router.post('/employees', requireRole('ADMIN', 'CONTROLLER'), wrap(async (req, res) => {
  const data = parse(employeeSchema, req.body);

  // The payroll number is the one identifier that must never repeat, so it is
  // checked before the softer duplicate-name warning below.
  if (data.empCode) {
    const codeTaken = await db.employee.findUnique({ where: { empCode: data.empCode } });
    if (codeTaken) {
      throw conflict('That employee code is already in use.', { empCode: `${codeTaken.name} already uses it.` });
    }
  }

  // Two people with the same name in the same department is almost always a
  // duplicate entry rather than a real coincidence.
  const clash = await db.employee.findFirst({
    where: { name: data.name, dept: data.dept, active: true },
  });
  if (clash) {
    throw conflict('That employee already exists.', { name: 'Someone with this name is already in that department.' });
  }

  if (data.email) {
    const taken = await db.employee.findUnique({ where: { email: data.email } });
    if (taken) throw conflict('That email is already listed.', { email: `${taken.name} already uses it.` });
  }

  const created = await db.employee.create({
    data: { ...data, empCode: data.empCode || null, email: data.email || null },
  });
  res.status(201).json(plain(created));
}));

router.patch('/employees/:id', requireRole('ADMIN', 'CONTROLLER'), wrap(async (req, res) => {
  const data = parse(employeePatchSchema, req.body);

  const existing = await db.employee.findUnique({
    where: { id: req.params.id },
    select: { id: true },
  });
  if (!existing) throw notFound('Employee');

  if (data.empCode) {
    const taken = await db.employee.findUnique({ where: { empCode: data.empCode } });
    if (taken && taken.id !== req.params.id) {
      throw conflict('That employee code is already in use.', { empCode: `${taken.name} already uses it.` });
    }
  }

  if (data.email) {
    const taken = await db.employee.findUnique({ where: { email: data.email } });
    if (taken && taken.id !== req.params.id) {
      throw conflict('That email is already listed.', { email: `${taken.name} already uses it.` });
    }
  }

  const row = await db.employee
    .update({
      where: { id: req.params.id },
      data: {
        ...data,
        ...(data.empCode === '' ? { empCode: null } : {}),
        ...(data.email === '' ? { email: null } : {}),
      },
    })
    .catch(() => null);
  if (!row) throw notFound('Employee');
  res.json(plain(row));
}));

router.delete('/employees/:id', requireRole('ADMIN'), wrap(async (req, res) => {
  if (req.query.force === '1') return res.json(await forceRemove('employee', req.params.id));

  const employee = await db.employee.findUnique({
    where: { id: req.params.id },
    include: {
      custodyOf: { select: { code: true, active: true } },
      _count: { select: { arranged: true, movedFrom: true, movedTo: true } },
    },
  });
  if (!employee) throw notFound('Employee');

  const holding = employee.custodyOf.filter((a) => a.active);
  if (holding.length) {
    throw badRequest(
      `Still holding ${holding.length} asset(s). Move them to another custodian first.`,
      { id: holding.map((a) => a.code).join(', ') }
    );
  }

  const dependents = employee.custodyOf.length + employee._count.arranged
    + employee._count.movedFrom + employee._count.movedTo;

  if (dependents === 0) {
    await db.$transaction(async (tx) => {
      await tx.user.deleteMany({ where: { employeeId: req.params.id } });
      await tx.employee.delete({ where: { id: req.params.id } });
    });
    return res.json({ action: 'DELETED', label: employee.name });
  }

  await db.$transaction(async (tx) => {
    await tx.employee.update({ where: { id: req.params.id }, data: { active: false } });
    // Someone who has left the company must not keep a working login.
    await tx.user.updateMany({ where: { employeeId: req.params.id }, data: { active: false } });
  });

  res.json({
    action: 'DEACTIVATED',
    label: employee.name,
    reason: `Kept on file because ${dependents} past record(s) still name them. Any login has been suspended.`,
  });
}));

export default router;
export { parse };