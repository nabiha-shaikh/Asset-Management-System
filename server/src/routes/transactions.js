import { Router } from 'express';
import { z } from 'zod';
import { db, plain } from '../db.js';
import { wrap, badRequest, notFound } from '../lib/errors.js';
import { depreciation } from '../lib/depreciation.js';
import { requireRole } from '../auth.js';
import { parse } from './master.js';
import { assertAllowed, mayUse, scopeWhere } from '../lib/scope.js';

const router = Router();
const todayIso = () => new Date().toISOString().slice(0, 10);

const notFuture = (field) => (value) => {
  if (value > todayIso()) throw badRequest('Check the highlighted fields.', { [field]: 'This date cannot be in the future.' });
};

async function liveAsset(req, code, field = 'assetCode') {
  const asset = await db.asset.findUnique({ where: { code } });
  // An asset outside the account's companies reads as one that does not exist,
  // so the error never confirms that some other company holds it.
  if (!asset || !mayUse(req, asset.businessId)) {
    throw badRequest('Check the highlighted fields.', { [field]: 'No asset with that code.' });
  }
  if (!asset.active) {
    throw badRequest('Check the highlighted fields.', {
      [field]: 'This asset has already left the live register.',
    });
  }
  return asset;
}

/* ========================================================================== */
/* Repair / sell / scrap                                                       */
/* ========================================================================== */
const ACTIVITY_INCLUDE = {
  asset: { select: { code: true, businessId: true, assetType: { select: { name: true } } } },
  approvedBy: { select: { id: true, name: true } },
  vendor: { select: { id: true, name: true } },
  procureBy: { select: { id: true, name: true } },
};

router.get('/activities', wrap(async (req, res) => {
  const where = {};
  if (req.query.type) where.type = req.query.type;
  const on = { ...scopeWhere(req) };
  if (req.query.assetCode) on.code = req.query.assetCode;
  if (Object.keys(on).length) where.asset = on;

  const rows = await db.activity.findMany({ where, include: ACTIVITY_INCLUDE, orderBy: { date: 'desc' } });
  res.json(plain(rows));
}));

const activitySchema = z.object({
  assetCode: z.string().trim().min(1, 'Select an asset.'),
  type: z.enum(['REPAIR', 'SELL', 'SCRAP'], { message: 'Choose an activity type.' }),
  date: z.string().date('Enter a valid date.'),
  description: z.string().trim().min(5, 'Describe what happened. An auditor reads this line first.'),
  approvedById: z.string().uuid('Select an authorising officer.'),
  vendorId: z.string().uuid().optional().or(z.literal('')),
  procureById: z.string().uuid().optional().or(z.literal('')),
  voucherRef: z.string().trim().optional().or(z.literal('')),
  jvRef: z.string().trim().optional().or(z.literal('')),
  cost: z.coerce.number().min(0, 'Amount cannot be negative.').optional().default(0),
});

router.post('/activities', requireRole('ADMIN', 'CONTROLLER'), wrap(async (req, res) => {
  const data = parse(activitySchema, req.body);
  notFuture('date')(data.date);

  const asset = await liveAsset(req, data.assetCode);

  // A repair keeps the asset on the register and is expensed, so book value is
  // untouched. A sale or a scrap retires it immediately.
  const nextStatus = { REPAIR: 'REPAIR', SELL: 'SOLD', SCRAP: 'SCRAPPED' }[data.type];
  const retires = data.type !== 'REPAIR';

  const activity = await db.$transaction(async (tx) => {
    const created = await tx.activity.create({
      data: {
        assetId: asset.id,
        type: data.type,
        date: new Date(data.date),
        description: data.description,
        approvedById: data.approvedById,
        vendorId: data.vendorId || null,
        procureById: data.procureById || null,
        voucherRef: data.voucherRef || null,
        jvRef: data.jvRef || null,
        cost: data.cost,
      },
      include: ACTIVITY_INCLUDE,
    });
    await tx.asset.update({
      where: { id: asset.id },
      data: { status: nextStatus, active: !retires },
    });
    return created;
  });

  res.status(201).json(plain(activity));
}));

/* ========================================================================== */
/* Movement                                                                    */
/* ========================================================================== */
const MOVEMENT_INCLUDE = {
  asset: { select: { code: true, businessId: true, assetType: { select: { name: true } } } },
  approvedBy: { select: { id: true, name: true } },
  fromStation: { select: { id: true, name: true } },
  toStation: { select: { id: true, name: true } },
  fromCompany: { select: { id: true, short: true, name: true } },
  toCompany: { select: { id: true, short: true, name: true } },
  toEmployee: { select: { id: true, name: true } },
};

router.get('/movements', wrap(async (req, res) => {
  const where = {};
  if (req.query.toStation) where.toStationId = req.query.toStation;
  const on = { ...scopeWhere(req) };
  if (req.query.assetCode) on.code = req.query.assetCode;
  if (Object.keys(on).length) where.asset = on;

  const rows = await db.movement.findMany({ where, include: MOVEMENT_INCLUDE, orderBy: { date: 'desc' } });
  res.json(plain(rows.map((m) => ({ ...m, interCompany: m.fromCompanyId !== m.toCompanyId }))));
}));

const movementSchema = z.object({
  assetCode: z.string().trim().min(1, 'Select an asset.'),
  date: z.string().date('Enter a valid date.'),
  description: z.string().trim().min(5, 'Say why the asset is being relocated.'),
  approvedById: z.string().uuid('Select an authorising officer.'),
  // Stations are no longer picked on the form; see below.
  toStationId: z.string().uuid().optional().or(z.literal('')),
  toCompanyId: z.string().uuid('Select the receiving company.').optional().or(z.literal('')),
  toEmployeeId: z.string().uuid().optional().or(z.literal('')),
  cost: z.coerce.number().min(0).optional().default(0),
  jvRef: z.string().trim().optional().or(z.literal('')),
});

router.post('/movements', requireRole('ADMIN', 'CONTROLLER'), wrap(async (req, res) => {
  const data = parse(movementSchema, req.body);
  notFuture('date')(data.date);

  const asset = await liveAsset(req, data.assetCode);

  data.toCompanyId = data.toCompanyId || asset.businessId;
  assertAllowed(req, data.toCompanyId, 'toCompanyId');

  // The from side is always read from the register rather than trusted from the
  // client, so movement history can never drift from the asset's actual position.
  const fromStationId = asset.currentStationId;
  const fromCompanyId = asset.businessId;

  const interCompany = data.toCompanyId !== fromCompanyId;
  const newCustodian = data.toEmployeeId && data.toEmployeeId !== asset.employeeId;
  if (!interCompany && !newCustodian && (!data.toStationId || data.toStationId === fromStationId)) {
    throw badRequest('Check the highlighted fields.', {
      toEmployeeId: 'Nothing changes. Pick another company or a new custodian.',
    });
  }

  // Without a destination station: stay put within the same company, or go to
  // the receiving company's first station (created if it has none yet).
  if (!data.toStationId) {
    if (!interCompany) {
      data.toStationId = fromStationId;
    } else {
      let station = await db.station.findFirst({
        where: { businessId: data.toCompanyId, active: true },
        orderBy: { createdAt: 'asc' },
      });
      if (!station) {
        const biz = await db.business.findUnique({ where: { id: data.toCompanyId } });
        if (!biz) throw notFound('Business');
        station = await db.station.create({
          data: { name: `${biz.name} Office`, city: '-', type: 'OFFICE', businessId: biz.id },
        });
      }
      data.toStationId = station.id;
    }
  }

  const toStation = await db.station.findUnique({ where: { id: data.toStationId } });
  if (!toStation) throw notFound('Station');

  const movement = await db.$transaction(async (tx) => {
    const fromEmployee = asset.employeeId
      ? await tx.employee.findUnique({
        where: { id: asset.employeeId },
        select: { id: true, name: true },
      })
      : null;
    if (asset.employeeId && !fromEmployee) throw notFound('Current custodian');
    const nextEmployee = data.toEmployeeId
      ? await tx.employee.findUnique({
        where: { id: data.toEmployeeId },
        select: { id: true, name: true },
      })
      : fromEmployee;
    if (data.toEmployeeId && !nextEmployee) throw notFound('New custodian');

    const created = await tx.movement.create({
      data: {
        assetId: asset.id,
        date: new Date(data.date),
        description: data.description,
        approvedById: data.approvedById,
        fromStationId,
        toStationId: data.toStationId,
        fromCompanyId,
        toCompanyId: data.toCompanyId,
        fromEmployeeId: fromEmployee?.id || null,
        fromEmployeeName: fromEmployee?.name ?? null,
        toEmployeeId: data.toEmployeeId || null,
        toEmployeeName: nextEmployee?.name ?? null,
        custodianSnapshotCaptured: true,
        cost: data.cost,
        jvRef: data.jvRef || null,
      },
      include: MOVEMENT_INCLUDE,
    });

    await tx.asset.update({
      where: { id: asset.id },
      data: {
        previousStationId: fromStationId,
        currentStationId: data.toStationId,
        businessId: data.toCompanyId,
        employeeId: data.toEmployeeId || asset.employeeId,
        officeLocation: data.toStationId === fromStationId ? asset.officeLocation : '',
      },
    });

    return created;
  });

  res.status(201).json(plain({ ...movement, interCompany }));
}));

/* ========================================================================== */
/* Disposal                                                                    */
/* ========================================================================== */
const DISPOSAL_INCLUDE = {
  asset: {
    select: {
      code: true, businessId: true, cost: true, depRate: true,
      procurementDate: true, salvageValue: true,
      assetType: { select: { name: true } },
    },
  },
  approvedBy: { select: { id: true, name: true } },
};

router.get('/disposals', wrap(async (req, res) => {
  const where = {};
  const on = { ...scopeWhere(req) };
  if (Object.keys(on).length) where.asset = on;
  const rows = await db.disposal.findMany({ where, include: DISPOSAL_INCLUDE, orderBy: { date: 'desc' } });
  res.json(plain(rows));
}));

/** Preview shown beside the form before anything is committed. */
router.get('/disposals/impact/:code', wrap(async (req, res) => {
  const asset = await db.asset.findUnique({ where: { code: req.params.code } });
  if (!asset || !mayUse(req, asset.businessId)) throw notFound('Asset');
  const recovery = Number(req.query.recovery || 0);
  const d = depreciation(asset.cost, asset.depRate, asset.procurementDate, new Date(), asset.salvageValue);
  const result = d.nbv - recovery;
  res.json({
    code: asset.code,
    status: asset.status,
    cost: Number(asset.cost),
    accumulated: Math.round(d.accumulated * 100) / 100,
    nbv: Math.round(d.nbv * 100) / 100,
    recovery,
    outcome: result > 0 ? 'LOSS' : result < 0 ? 'GAIN' : 'NEUTRAL',
    amount: Math.abs(Math.round(result * 100) / 100),
    fullyDepreciated: d.fullyDepreciated,
  });
}));

const disposalSchema = z.object({
  assetCode: z.string().trim().min(1, 'Select an asset.'),
  date: z.string().date('Enter a valid date.'),
  description: z.string().trim().min(5, 'Say how the asset left the business.'),
  approvedById: z.string().uuid('Select an authorising officer.'),
  cost: z.coerce.number().min(0).optional().default(0),
});

router.post('/disposals', requireRole('ADMIN', 'CONTROLLER'), wrap(async (req, res) => {
  const data = parse(disposalSchema, req.body);
  notFuture('date')(data.date);

  const asset = await db.asset.findUnique({ where: { code: data.assetCode } });
  if (!asset || !mayUse(req, asset.businessId)) {
    throw badRequest('Check the highlighted fields.', { assetCode: 'No asset with that code.' });
  }
  if (asset.status === 'DISPOSED') {
    throw badRequest('Check the highlighted fields.', { assetCode: 'This asset has already been disposed.' });
  }

  // Book value is frozen at the disposal date. Depreciation stops here, so
  // re-running an old report later still shows the amount actually written out.
  const d = depreciation(asset.cost, asset.depRate, asset.procurementDate, new Date(data.date), asset.salvageValue);

  const disposal = await db.$transaction(async (tx) => {
    const created = await tx.disposal.create({
      data: {
        assetId: asset.id,
        date: new Date(data.date),
        description: data.description,
        approvedById: data.approvedById,
        cost: data.cost,
        writtenOut: Math.round(d.nbv * 100) / 100,
      },
      include: DISPOSAL_INCLUDE,
    });
    await tx.asset.update({
      where: { id: asset.id },
      data: { status: 'DISPOSED', active: false },
    });
    return created;
  });

  res.status(201).json(plain(disposal));
}));

/* ========================================================================== */
/* Void                                                                        */
/* ========================================================================== */
/**
 * Transactions are never deleted. A deleted repair or movement would make last
 * month's report disagree with itself, and an auditor has no way to tell that
 * something was removed at all.
 *
 * Voiding keeps the row, stamps it with a reason and a time, and undoes the
 * effect it had on the asset. The entry stays visible in every report, struck
 * through, which is exactly what a correction should look like.
 */
const voidSchema = z.object({
  reason: z.string().trim().min(5, 'Say why this entry is being voided. It stays on the record.'),
});

/** Works out what an asset's status should be once an entry is undone. */
async function recomputeStatus(tx, assetId) {
  const [asset, disposal, latest] = await Promise.all([
    tx.asset.findUnique({ where: { id: assetId } }),
    tx.disposal.findFirst({ where: { assetId, voidedAt: null } }),
    tx.activity.findFirst({
      where: { assetId, voidedAt: null },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    }),
  ]);

  if (disposal) return { status: 'DISPOSED', active: false };
  if (latest?.type === 'SELL') return { status: 'SOLD', active: false };
  if (latest?.type === 'SCRAP') return { status: 'SCRAPPED', active: false };
  if (latest?.type === 'REPAIR') return { status: 'REPAIR', active: true };

  // Nothing left pointing at it, so fall back to whatever it was registered as.
  return { status: asset.status === 'IDLE' ? 'IDLE' : 'ACTIVE', active: true };
}

router.post('/activities/:id/void', requireRole('ADMIN'), wrap(async (req, res) => {
  const { reason } = parse(voidSchema, req.body);

  const activity = await db.activity.findUnique({
    where: { id: req.params.id },
    include: { asset: { select: { businessId: true } } },
  });
  if (!activity || !mayUse(req, activity.asset.businessId)) throw notFound('Activity');
  if (activity.voidedAt) throw badRequest('This entry has already been voided.');

  const result = await db.$transaction(async (tx) => {
    const updated = await tx.activity.update({
      where: { id: req.params.id },
      data: { voidedAt: new Date(), voidReason: `${reason} — voided by ${req.user.name}` },
      include: ACTIVITY_INCLUDE,
    });
    const next = await recomputeStatus(tx, activity.assetId);
    await tx.asset.update({ where: { id: activity.assetId }, data: next });
    return { updated, next };
  });

  res.json(plain({ ...result.updated, assetStatus: result.next.status }));
}));

router.post('/movements/:id/void', requireRole('ADMIN'), wrap(async (req, res) => {
  const { reason } = parse(voidSchema, req.body);

  const movement = await db.movement.findUnique({
    where: { id: req.params.id },
    include: { asset: { select: { businessId: true } } },
  });
  if (!movement || !mayUse(req, movement.asset.businessId)) throw notFound('Movement');
  if (movement.voidedAt) throw badRequest('This entry has already been voided.');

  // Only the most recent move can be undone. Unwinding an older one would leave
  // the moves that came after it describing a journey that never happened.
  const newer = await db.movement.findFirst({
    where: { assetId: movement.assetId, voidedAt: null, createdAt: { gt: movement.createdAt } },
  });
  if (newer) {
    throw badRequest('A later movement exists for this asset. Void that one first, newest to oldest.');
  }

  const updated = await db.$transaction(async (tx) => {
    const row = await tx.movement.update({
      where: { id: req.params.id },
      data: { voidedAt: new Date(), voidReason: `${reason} — voided by ${req.user.name}` },
      include: MOVEMENT_INCLUDE,
    });
    // Put the asset back exactly where it came from.
    await tx.asset.update({
      where: { id: movement.assetId },
      data: {
        currentStationId: movement.fromStationId,
        businessId: movement.fromCompanyId,
        ...(movement.custodianSnapshotCaptured ? { employeeId: movement.fromEmployeeId } : {}),
        previousStationId: null,
      },
    });
    return row;
  });

  res.json(plain(updated));
}));

router.post('/disposals/:id/void', requireRole('ADMIN'), wrap(async (req, res) => {
  const { reason } = parse(voidSchema, req.body);

  const disposal = await db.disposal.findUnique({
    where: { id: req.params.id },
    include: { asset: { select: { businessId: true } } },
  });
  if (!disposal || !mayUse(req, disposal.asset.businessId)) throw notFound('Disposal');
  if (disposal.voidedAt) throw badRequest('This entry has already been voided.');

  const result = await db.$transaction(async (tx) => {
    const row = await tx.disposal.update({
      where: { id: req.params.id },
      data: { voidedAt: new Date(), voidReason: `${reason} — voided by ${req.user.name}` },
      include: DISPOSAL_INCLUDE,
    });
    // Depreciation starts running again from where it left off.
    const next = await recomputeStatus(tx, disposal.assetId);
    await tx.asset.update({ where: { id: disposal.assetId }, data: next });
    return { row, next };
  });

  res.json(plain({ ...result.row, assetStatus: result.next.status }));
}));

export default router;