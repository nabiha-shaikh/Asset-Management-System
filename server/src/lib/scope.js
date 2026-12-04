import { badRequest, notFound } from './errors.js';

/**
 * Which companies a request is allowed to touch.
 *
 * The rule is deliberately inverted: an account with no businesses attached is
 * unrestricted. That keeps every account created before this feature working
 * exactly as it did, and it is the natural way to express group-level access.
 * Attaching even one business flips the account into a narrowed view.
 *
 * Every route reads the list off the verified token holder rather than trusting
 * a business id sent by the browser, so changing the URL gets nobody anywhere.
 */
export const isUnrestricted = (req) => !req.user?.businessIds?.length;

export const allowedIds = (req) => (isUnrestricted(req) ? null : req.user.businessIds);

/** True when this request may read or write records belonging to `id`. */
export function mayUse(req, id) {
    return isUnrestricted(req) || req.user.businessIds.includes(id);
}

/**
 * Turns the ?business= scope switch into a Prisma filter, clamped to what the
 * account may see. Asking for a company outside the list reads as "not found"
 * rather than quietly widening to everything.
 */
export function scopeWhere(req, field = 'businessId') {
    const requested = req.query.business;
    const ids = allowedIds(req);

    if (requested) {
        if (ids && !ids.includes(requested)) throw notFound('Business');
        return { [field]: requested };
    }
    return ids ? { [field]: { in: ids } } : {};
}

/** Guard for a business id arriving in a request body. */
export function assertAllowed(req, id, field = 'businessId') {
    if (mayUse(req, id)) return;
    throw badRequest('Check the highlighted fields.', {
        [field]: 'Your account is not assigned to that business.',
    });
}