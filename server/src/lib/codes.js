import { badRequest, conflict, notFound } from './errors.js';

const pad = (n, width = 4) => String(n).padStart(width, '0');

/**
 * Asset type prefixes carry the owning business, e.g. LAP-XG or LAP-HOO.
 * Returns the business part (XG / HOO), or null for an old style prefix (LAP).
 */
export const typeBusiness = (typeCode) => {
  const i = String(typeCode || '').lastIndexOf('-');
  return i > 0 ? typeCode.slice(i + 1) : null;
};

/** LAP-XG + XG -> LAP-XG-0001. Old style LAP + XG -> LAP-XG-0001 as well. */
function buildCode(type, business, number) {
  const owner = typeBusiness(type.code);
  return owner ? `${type.code}-${pad(number)}` : `${type.code}-${business.short}-${pad(number)}`;
}

/**
 * Builds the human readable asset code: TYPE-BUSINESS-SEQUENCE, e.g. LAP-AWMIT-0004.
 *
 * The sequence lives in its own table with a unique constraint on
 * (assetTypeId, businessId). Reserving a number always happens inside the same
 * transaction that inserts the asset, so two people saving at once can never
 * receive the same code, and a rolled back insert does not burn a number.
 */
export async function reserveCode(tx, assetTypeId, businessId) {
  const [type, business] = await Promise.all([
    tx.assetType.findUnique({ where: { id: assetTypeId } }),
    tx.business.findUnique({ where: { id: businessId } }),
  ]);
  if (!type) throw notFound('Asset type');
  if (!business) throw notFound('Business');

  const owner = typeBusiness(type.code);
  if (owner && owner !== business.short) {
    throw badRequest('Check the highlighted fields.', {
      assetTypeId: `${type.code} belongs to ${owner}. Pick a ${business.short} asset type for ${business.name}.`,
    });
  }

  const seq = await tx.codeSequence.upsert({
    where: { assetTypeId_businessId: { assetTypeId, businessId } },
    create: { assetTypeId, businessId, next: 2 },
    update: { next: { increment: 1 } },
  });

  // upsert returns the row after the write, so a create gives next=2 and the
  // number we just consumed is 1.
  const number = seq.next - 1;
  const code = buildCode(type, business, number);

  const clash = await tx.asset.findUnique({ where: { code } });
  if (clash) throw conflict(`Asset code ${code} already exists.`);

  return code;
}

/** Read-only preview used by the entry form. Does not consume a number. */
export async function peekCode(db, assetTypeId, businessId) {
  const [type, business, seq] = await Promise.all([
    db.assetType.findUnique({ where: { id: assetTypeId } }),
    db.business.findUnique({ where: { id: businessId } }),
    db.codeSequence.findUnique({
      where: { assetTypeId_businessId: { assetTypeId, businessId } },
    }),
  ]);
  if (!type || !business) return null;
  const owner = typeBusiness(type.code);
  if (owner && owner !== business.short) return null;
  return buildCode(type, business, seq ? seq.next : 1);
}
