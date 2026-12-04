import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { db } from './db.js';
import { HttpError } from './lib/errors.js';

const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const TTL = '12h';

export const hash = (plainText) => bcrypt.hash(plainText, 10);
export const verify = (plainText, hashed) => bcrypt.compare(plainText, hashed);

export const sign = (user) =>
  jwt.sign({ sub: user.id, email: user.email, role: user.role }, SECRET, { expiresIn: TTL });

/** Attaches req.user, or rejects with 401. */
export async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw new HttpError(401, 'Sign in to continue.');

    const payload = jwt.verify(token, SECRET);
    const user = await db.user.findUnique({
      where: { id: payload.sub },
      include: { businesses: { select: { id: true } } },
    });
    if (!user || !user.active) throw new HttpError(401, 'This account is no longer active.');

    // An empty list means no restriction. Routes read this, never the browser.
    req.user = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      businessIds: user.businesses.map((b) => b.id),
    };
    next();
  } catch (err) {
    next(err instanceof HttpError ? err : new HttpError(401, 'Your session has expired. Sign in again.'));
  }
}

/** Route guard: requireRole('ADMIN', 'CONTROLLER') */
export const requireRole = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return next(new HttpError(403, 'Your role does not allow this action.'));
  }
  next();
};
