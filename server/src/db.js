import { PrismaClient } from '@prisma/client';

/**
 * Prisma returns Decimal objects for money columns. Everything downstream
 * (JSON responses, arithmetic, CSV) wants plain numbers, so serialise them once
 * here rather than sprinkling .toNumber() through the routes.
 */
export const db = new PrismaClient({
  log: process.env.NODE_ENV === 'production' ? ['warn', 'error'] : ['warn', 'error'],
});

export function plain(value) {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(plain);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    if (typeof value.toNumber === 'function') return value.toNumber(); // Prisma Decimal
    const out = {};
    for (const key of Object.keys(value)) out[key] = plain(value[key]);
    return out;
  }
  return value;
}
