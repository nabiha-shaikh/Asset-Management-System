import { Router } from 'express';
import { z } from 'zod';
import { db, plain } from '../db.js';
import { wrap, badRequest, conflict, notFound } from '../lib/errors.js';
import { peekCode, typeBusiness } from '../lib/codes.js';
import { depreciation } from '../lib/depreciation.js';
import { decryptCredentials, encryptCredentials } from '../lib/credentialsCrypto.js';
import { requireRole } from '../auth.js';
import { parse } from './master.js';
import { assertAllowed, mayUse, scopeWhere } from '../lib/scope.js';

const router = Router();

const ASSET_INCLUDE = {
  assetType: { select: { id: true, code: true, name: true, depRate: true } },
  business: { select: { id: true, name: true, short: true } },
  procureCompany: { select: { id: true, name: true, short: true } },
  currentStation: { select: { id: true, name: true, city: true } },
  previousStation: { select: { id: true, name: true } },
  employee: { select: { id: true, name: true, dept: true, email: true } },
  vendor: { select: { id: true, name: true } },
  approvedBy: { select: { id: true, name: true, title: true } },
};

/**
 * Adds the derived depreciation block. The client never recomputes these for
 * display — it only previews unsaved values — so the register, the reports and
 * any export always agree.
 */
export function withDepreciation(asset, asOf = new Date()) {
  const d = depreciation(asset.cost, asset.depRate, asset.procurementDate, asOf, asset.salvageValue);
  return {
    ...plain(asset),
    depreciation: {
      annual: round(d.annual),
      monthly: round(d.monthly),
      accumulated: round(d.accumulated),
      nbv: round(d.nbv),
      heldYears: Number(d.heldYears.toFixed(2)),
      lifeYears: Number.isFinite(d.lifeYears) ? Number(d.lifeYears.toFixed(2)) : null,
      fullyDepreciated: d.fullyDepreciated,
    },
  };
}
const round = (n) => Math.round(n * 100) / 100;

/* -------------------------------------------------------------------------- */
/* List                                                                        */
/* -------------------------------------------------------------------------- */
router.get('/', wrap(async (req, res) => {
  const { assetType, station, status, q, live } = req.query;

  const where = { ...scopeWhere(req) };
  if (assetType) where.assetTypeId = assetType;
  if (station) where.currentStationId = station;
  if (status) where.status = status;
  if (live === 'true') where.active = true;
  if (q) {
    where.OR = [
      { code: { contains: q, mode: 'insensitive' } },
      { detail: { contains: q, mode: 'insensitive' } },
      { procureVoucherNo: { contains: q, mode: 'insensitive' } },
      { officeLocation: { contains: q, mode: 'insensitive' } },
    ];
  }

  const rows = await db.asset.findMany({ where, include: ASSET_INCLUDE, orderBy: { code: 'asc' } });
  res.json(rows.map((r) => withDepreciation(r)));
}));

router.get('/next-code', wrap(async (req, res) => {
  const { assetTypeId, businessId } = req.query;
  if (!assetTypeId || !businessId) return res.json({ code: null });
  if (!mayUse(req, businessId)) return res.json({ code: null });
  res.json({ code: await peekCode(db, assetTypeId, businessId) });
}));

router.get('/:code', wrap(async (req, res) => {
  const asset = await db.asset.findUnique({
    where: { code: req.params.code },
    include: {
      ...ASSET_INCLUDE,
      activities: { orderBy: { date: 'desc' }, include: { approvedBy: true, vendor: true } },
      movements: {
        orderBy: { date: 'desc' },
        include: { approvedBy: true, fromStation: true, toStation: true, fromCompany: true, toCompany: true },
      },
      disposals: { orderBy: { date: 'desc' }, include: { approvedBy: true } },
    },
  });
  if (!asset || !mayUse(req, asset.businessId)) throw notFound('Asset');
  res.json(withDepreciation(asset));
}));

/* -------------------------------------------------------------------------- */
/* Create                                                                      */
/* -------------------------------------------------------------------------- */
// The code is printed on a QR code sticker fixed to the item, and typed or scanned
// in at registration. 
const optionalCostSchema = z.preprocess(
  (value) => value === '' || value === null ? undefined : value,
  z.coerce.number().gt(0, 'Cost must be greater than zero.').optional()
);

const assetSchema = z.object({
  code: z.string().trim().toUpperCase()
    .min(1, 'Enter the asset code.')
    .max(40, 'Keep the code under 40 characters.')
    .regex(/^[A-Z0-9][A-Z0-9.-]*$/, 'Use letters, digits, dash or dot only. No spaces.'),
  assetTypeId: z.string().uuid('Select a category.'),
  businessId: z.string().uuid('Select the owning business.'),
  // Station, voucher, rate and office location are no longer asked for on the
  // form. The columns still exist, so they get sensible defaults below.
  currentStationId: z.string().uuid().optional().or(z.literal('')),
  employeeId: z.string().uuid().optional().or(z.literal('')),
  laptopName: z.string().trim().max(200).optional().or(z.literal('')),
  userPassword: z.string().max(500).optional(),
  procurementDate: z.string().date('Enter a valid date.').optional().or(z.literal('')),
  procureCompanyId: z.string().uuid('Select the company that paid.'),
  procureVoucherNo: z.string().trim().optional().default(''),
  vendorId: z.string().uuid('Select a vendor.').optional().nullable().or(z.literal('')),
  approvedById: z.string().uuid('Select an authorising officer.'),
  officeLocation: z.string().trim().optional().default(''),
  detail: z.string().trim().optional().or(z.literal('')),
  cost: optionalCostSchema,
  depRate: z.coerce.number().min(0, 'Enter a rate between 0 and 100.').max(100, 'Enter a rate between 0 and 100.').optional().default(0),
  salvageValue: z.coerce.number().min(0).optional().default(0),
  status: z.enum(['ACTIVE', 'IDLE']).optional().default('ACTIVE'),
  previousStationId: z.string().uuid().optional().or(z.literal('')),
  createdDate: z.string().date().optional().or(z.literal('')),
});

router.post('/', requireRole('ADMIN', 'CONTROLLER'), wrap(async (req, res) => {
  const data = parse(assetSchema, req.body);
  if (data.userPassword && req.user.role !== 'ADMIN') {
    throw badRequest('Only an administrator can save credentials during registration.', {
      userPassword: 'Ask an administrator to enter this credential.',
    });
  }
  assertAllowed(req, data.businessId);
  assertAllowed(req, data.procureCompanyId, 'procureCompanyId');

  const todayIso = new Date().toISOString().slice(0, 10);
  if (data.procurementDate && data.procurementDate > todayIso) {
    throw badRequest('Check the highlighted fields.', { procurementDate: 'Procurement cannot be in the future.' });
  }
  if (
    (data.cost !== undefined && data.salvageValue >= data.cost) ||
    (data.cost === undefined && data.salvageValue > 0)
  ) {
    throw badRequest('Check the highlighted fields.', { salvageValue: 'Salvage must be below the asset cost.' });
  }

  const [type, business, clash] = await Promise.all([
    db.assetType.findUnique({ where: { id: data.assetTypeId } }),
    db.business.findUnique({ where: { id: data.businessId } }),
    db.asset.findUnique({ where: { code: data.code }, select: { code: true } }),
  ]);
  if (!type) throw badRequest('Check the highlighted fields.', { assetTypeId: 'That asset type no longer exists.' });
  if (!business) throw badRequest('Check the highlighted fields.', { businessId: 'That business no longer exists.' });

  const owner = typeBusiness(type.code);
  if (owner && owner !== business.short) {
    throw badRequest('Check the highlighted fields.', {
      assetTypeId: `${type.code} belongs to ${owner}. Pick a ${business.short} asset type for ${business.name}.`,
    });
  }
  // The sticker code must begin with the type prefix, e.g. LAP-XG-0001 for LAP-XG.
  if (!(data.code.startsWith(`${type.code}-`) && data.code.length > type.code.length + 1)) {
    throw badRequest('Check the highlighted fields.', {
      code: `The code must start with ${type.code}- for this asset type, e.g. ${type.code}-0001.`,
    });
  }
  if (clash) {
    throw conflict(`Asset code ${data.code} is already on the register.`, {
      code: 'This code is already used by another asset. Check the sticker.',
    });
  }

  // Every asset row needs a station. Use the business's first station, and
  // create a default one for the business if it has none yet.
  if (!data.currentStationId) {
    let station = await db.station.findFirst({
      where: { businessId: business.id, active: true },
      orderBy: { createdAt: 'asc' },
    });
    if (!station) {
      station = await db.station.create({
        data: { name: `${business.name} Office`, city: '-', type: 'OFFICE', businessId: business.id },
      });
    }
    data.currentStationId = station.id;
  }

  // The unique index on code still guards against two people saving the same
  // sticker at the same moment; the loser gets a 409 from the error handler.
  const asset = await db.$transaction(async (tx) => {
    const created = await tx.asset.create({
      data: {
        code: data.code,
        assetTypeId: data.assetTypeId,
        businessId: data.businessId,
        currentStationId: data.currentStationId,
        previousStationId: data.previousStationId || null,
        employeeId: data.employeeId || null,
        laptopName: data.laptopName || null,
        officeLocation: data.officeLocation,
        detail: data.detail || null,
        procurementDate: data.procurementDate ? new Date(data.procurementDate) : null,
        procureCompanyId: data.procureCompanyId,
        procureVoucherNo: data.procureVoucherNo,
        vendorId: data.vendorId || null,
        approvedById: data.approvedById,
        cost: data.cost ?? null,
        depRate: data.depRate,
        salvageValue: data.salvageValue,
        status: data.status,
        active: true,
        createdDate: new Date(data.createdDate || todayIso),
      },
      include: ASSET_INCLUDE,
    });

    if (data.userPassword) {
      await tx.assetCredentials.create({
        data: {
          assetId: created.id,
          encryptedData: encryptCredentials({
            userName: '',
            laptopPassword: data.userPassword,
            cmsPassword: '',
            hrmsPassword: '',
            note: '',
          }),
        },
      });
    }

    return created;
  });

  res.status(201).json(withDepreciation(asset));
}));

/* -------------------------------------------------------------------------- */
/* Update                                                                      */
/* -------------------------------------------------------------------------- */
/**
 * Descriptive fields can be corrected freely. The three valuation fields are
 * different: changing any of them silently rewrites every past report, so they
 * are administrator only and require a written reason, which is appended to the
 * asset description as a permanent note.
 */
const DESCRIPTIVE = ['detail', 'laptopName', 'officeLocation', 'employeeId', 'status', 'currentStationId', 'previousStationId', 'procureVoucherNo', 'vendorId', 'approvedById', 'assetTypeId'];
const VALUATION = ['cost', 'depRate', 'salvageValue', 'procurementDate'];

const patchSchema = z.object({
  detail: z.string().trim().optional(),
  officeLocation: z.string().trim().min(1, 'Say where inside the station it sits.').optional(),
  employeeId: z.string().uuid().optional().or(z.literal('')),
  assetTypeId: z.string().uuid('Select a category.').optional(),
  laptopName: z.string().trim().max(200).optional().or(z.literal('')),
  currentStationId: z.string().uuid('Select a station.').optional(),
  previousStationId: z.string().uuid().optional().or(z.literal('')),
  procureVoucherNo: z.string().trim().min(1, 'Enter the purchase voucher number.').optional(),
  vendorId: z.string().uuid('Select a vendor.').optional().nullable().or(z.literal('')),
  approvedById: z.string().uuid('Select an authorising officer.').optional(),
  status: z.enum(['ACTIVE', 'IDLE', 'REPAIR', 'TRANSIT']).optional(),
  userPassword: z.string().max(500).optional(),

  cost: optionalCostSchema,
  depRate: z.coerce.number().min(0).max(100, 'Enter a rate between 0 and 100.').optional(),
  salvageValue: z.coerce.number().min(0).optional(),
  procurementDate: z.string().date('Enter a valid date.').optional().or(z.literal('')),
  reason: z.string().trim().optional(),
});

router.patch('/:code', requireRole('ADMIN', 'CONTROLLER'), wrap(async (req, res) => {
  const data = parse(patchSchema, req.body);
  if (data.userPassword && req.user.role !== 'ADMIN') {
    throw badRequest('Only an administrator can save credentials during registration.', {
      userPassword: 'Ask an administrator to enter this credential.',
    });
  }

  const existing = await db.asset.findUnique({ where: { code: req.params.code } });
  if (!existing || !mayUse(req, existing.businessId)) throw notFound('Asset');
  if (!existing.active) {
    throw badRequest('This asset has left the live register. Reverse the disposal before editing it.');
  }
  if (data.assetTypeId !== undefined) {
    const [type, business] = await Promise.all([
      db.assetType.findUnique({ where: { id: data.assetTypeId }, select: { code: true, active: true } }),
      db.business.findUnique({ where: { id: existing.businessId }, select: { short: true } }),
    ]);
    if (!type?.active) throw badRequest('Check the highlighted fields.', { assetTypeId: 'That category is no longer available.' });
    if (!business || typeBusiness(type.code) !== business.short) {
      throw badRequest('Check the highlighted fields.', { assetTypeId: 'Choose a category for the same business as this asset.' });
    }
  }

  const touchesValuation = VALUATION.some((f) => {
    if (data[f] === undefined) return false;
    if (f === 'procurementDate') {
      const current = existing.procurementDate?.toISOString().slice(0, 10) || '';
      return (data.procurementDate || '') !== current;
    }
    return String(data[f]) !== String(existing[f]);
  });

  if (touchesValuation) {
    if (req.user.role !== 'ADMIN') {
      throw badRequest('Only an administrator can correct cost, rate or procurement date.', {
        cost: 'Ask an administrator to make this correction.',
      });
    }
    if (!data.reason || data.reason.length < 5) {
      throw badRequest('Check the highlighted fields.', {
        reason: 'Say why the valuation is being corrected. This is kept on the record.',
      });
    }
    if (data.procurementDate && data.procurementDate > new Date().toISOString().slice(0, 10)) {
      throw badRequest('Check the highlighted fields.', { procurementDate: 'Procurement cannot be in the future.' });
    }
  }

  const update = {};
  for (const f of DESCRIPTIVE) if (data[f] !== undefined) update[f] = data[f] === '' ? null : data[f];
  for (const f of VALUATION) {
    if (data[f] !== undefined) {
      update[f] = f === 'procurementDate'
        ? (data[f] ? new Date(data[f]) : null)
        : data[f];
    }
  }

  if (touchesValuation) {
    const stamp = new Date().toISOString().slice(0, 10);
    const note = `[${stamp}] Valuation corrected by ${req.user.name}: ${data.reason}`;
    update.detail = `${update.detail ?? existing.detail ?? ''}\n${note}`.trim();
  }

  const asset = await db.$transaction(async (tx) => {
    const updated = await tx.asset.update({
      where: { code: req.params.code },
      data: update,
      include: ASSET_INCLUDE,
    });

    if (data.userPassword) {
      const record = await tx.assetCredentials.findUnique({ where: { assetId: existing.id } });
      const credentials = {
        userName: '',
        laptopPassword: '',
        cmsPassword: '',
        hrmsPassword: '',
        note: '',
        ...(record ? decryptCredentials(record.encryptedData) : {}),
        laptopPassword: data.userPassword,
      };
      await tx.assetCredentials.upsert({
        where: { assetId: existing.id },
        create: { assetId: existing.id, encryptedData: encryptCredentials(credentials) },
        update: { encryptedData: encryptCredentials(credentials) },
      });
    }

    return updated;
  });
  res.json(withDepreciation(asset));
}));

/* -------------------------------------------------------------------------- */
/* Delete                                                                      */
/* -------------------------------------------------------------------------- */
/**
 * Only ever removes an asset that has no history at all, which in practice means
 * one registered by mistake a few minutes ago. Anything with a repair, movement
 * or disposal against it stays, because deleting it would leave those entries
 * pointing at nothing. Retire those through the disposal form instead.
 */
router.delete('/:code', requireRole('ADMIN'), wrap(async (req, res) => {
  const asset = await db.asset.findUnique({
    where: { code: req.params.code },
    include: { _count: { select: { activities: true, movements: true, disposals: true } } },
  });
  if (!asset || !mayUse(req, asset.businessId)) throw notFound('Asset');

  const history = asset._count.activities + asset._count.movements + asset._count.disposals;

  // Deleting the asset cascades to its own activities, movements and disposals
  // through the schema, so nothing is left pointing at a code that is gone.
  if (history > 0 && req.query.force === '1') {
    await db.asset.delete({ where: { code: req.params.code } });
    return res.json({
      action: 'DELETED',
      forced: true,
      label: asset.code,
      removed: {
        activities: asset._count.activities,
        movements: asset._count.movements,
        disposals: asset._count.disposals,
      },
    });
  }

  if (history > 0) {
    throw badRequest(
      `${asset.code} has ${history} transaction(s) against it, so it cannot be deleted. Dispose of it instead, which keeps the history and takes it off the live register.`
    );
  }

  // The code is not returned to the sequence. Reusing a number would let a new
  // asset inherit an old printed tag.
  await db.asset.delete({ where: { code: req.params.code } });
  res.json({ action: 'DELETED', label: asset.code });
}));

export default router;
export { ASSET_INCLUDE };