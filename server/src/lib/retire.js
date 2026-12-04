import { db } from '../db.js';
import { badRequest, notFound } from './errors.js';

/**
 * Deletes a master record, or deactivates it when something already points at it.
 *
 * The distinction matters. A vendor nobody has used is just a typo and should
 * disappear cleanly. A vendor behind forty assets is part of the history: the
 * row has to survive, otherwise every one of those assets loses the answer to
 * "who did we buy this from". So anything with dependents is deactivated, which
 * removes it from dropdowns while leaving old records readable.
 *
 * @param {string} model    Prisma model name, e.g. 'vendor'
 * @param {string} id       record id
 * @param {Array}  guards   [{ count, label }] — how many things depend on it
 * @param {Array}  blockers [{ count, message }] — reasons to refuse outright
 */
export async function removeOrDeactivate(model, id, { guards = [], blockers = [], label = 'Record' } = {}) {
    const existing = await db[model].findUnique({ where: { id } });
    if (!existing) throw notFound(label);

    for (const blocker of blockers) {
        if (blocker.count > 0) throw badRequest(blocker.message);
    }

    const dependents = guards.reduce((sum, g) => sum + g.count, 0);

    if (dependents === 0) {
        await db[model].delete({ where: { id } });
        return { action: 'DELETED', label: existing.name || label };
    }

    const detail = guards
        .filter((g) => g.count > 0)
        .map((g) => `${g.count} ${g.label}${g.count === 1 ? '' : 's'}`)
        .join(', ');

    await db[model].update({ where: { id }, data: { active: false } });
    return {
        action: 'DEACTIVATED',
        label: existing.name || label,
        reason: `Kept on file because ${detail} still reference it. It no longer appears in dropdowns.`,
    };
}