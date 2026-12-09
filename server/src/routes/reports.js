import { Router } from 'express';
import { db, plain } from '../db.js';
import { wrap } from '../lib/errors.js';
import { depreciation, yearsBetween } from '../lib/depreciation.js';
import { allowedIds, scopeWhere } from '../lib/scope.js';

const router = Router();
const round = (n) => Math.round(n * 100) / 100;

/** Every report honours the business scope switch in the top bar. */
const scope = (req) => scopeWhere(req);
const asOfDate = (req) => (req.query.asOf ? new Date(req.query.asOf) : new Date());

const ASSET_FIELDS = {
  id: true, code: true, cost: true, depRate: true, salvageValue: true,
  procurementDate: true, status: true, active: true,
  assetTypeId: true, businessId: true, currentStationId: true,
};

async function scopedAssets(req, extra = {}) {
  return db.asset.findMany({ where: { ...scope(req), ...extra } });
}

/* ========================================================================== */
/* Overview dashboard                                                          */
/* ========================================================================== */
router.get('/overview', wrap(async (req, res) => {
  const asOf = asOfDate(req);
  const assets = await db.asset.findMany({
    where: scope(req),
    select: { ...ASSET_FIELDS, assetType: { select: { id: true, name: true } } },
  });

  const live = assets.filter((a) => a.active);
  const datedLive = live.filter((a) => a.procurementDate);
  const dep = live.map((a) => depreciation(a.cost, a.depRate, a.procurementDate, asOf, a.salvageValue));

  const gross = live.reduce((s, a) => s + Number(a.cost), 0);
  const nbv = dep.reduce((s, d) => s + d.nbv, 0);
  const annual = dep.reduce((s, d) => s + d.annual, 0);

  const byCategory = {};
  live.forEach((a, i) => {
    const key = a.assetType.name;
    byCategory[key] = byCategory[key] || { name: key, count: 0, cost: 0, nbv: 0 };
    byCategory[key].count += 1;
    byCategory[key].cost += Number(a.cost);
    byCategory[key].nbv += dep[i].nbv;
  });

  const [activities, movements, disposals] = await Promise.all([
    db.activity.findMany({
      where: { voidedAt: null, asset: scope(req) },
      take: 10, orderBy: { date: 'desc' },
      include: { asset: { select: { code: true } }, approvedBy: { select: { name: true } } },
    }),
    db.movement.findMany({
      where: { voidedAt: null, asset: scope(req) },
      take: 10, orderBy: { date: 'desc' },
      include: { asset: { select: { code: true } }, approvedBy: { select: { name: true } } },
    }),
    db.disposal.findMany({
      where: { voidedAt: null, asset: scope(req) },
      take: 10, orderBy: { date: 'desc' },
      include: { asset: { select: { code: true } }, approvedBy: { select: { name: true } } },
    }),
  ]);

  const feed = [
    ...activities.map((a) => ({ kind: a.type, date: a.date, code: a.asset.code, text: a.description, who: a.approvedBy.name, amount: Number(a.cost) })),
    ...movements.map((m) => ({ kind: 'MOVEMENT', date: m.date, code: m.asset.code, text: m.description, who: m.approvedBy.name, amount: Number(m.cost) })),
    ...disposals.map((x) => ({ kind: 'DISPOSAL', date: x.date, code: x.asset.code, text: x.description, who: x.approvedBy.name, amount: Number(x.cost) })),
  ].sort((a, b) => b.date - a.date).slice(0, 8);

  res.json(plain({
    totals: {
      assetCount: assets.length,
      liveCount: live.length,
      grossCost: round(gross),
      nbv: round(nbv),
      accumulated: round(gross - nbv),
      annualCharge: round(annual),
      monthlyCharge: round(annual / 12),
      retainedPct: gross ? Math.round((nbv / gross) * 100) : 0,
      underRepair: assets.filter((a) => a.status === 'REPAIR').length,
      retired: assets.filter((a) => !a.active).length,
      fullyDepreciatedLive: dep.filter((d) => d.fullyDepreciated).length,
      averageAgeYears: datedLive.length
        ? round(datedLive.reduce((s, a) => s + yearsBetween(a.procurementDate, asOf), 0) / datedLive.length)
        : 0,
    },
    byCategory: Object.values(byCategory)
      .map((c) => ({ ...c, cost: round(c.cost), nbv: round(c.nbv) }))
      .sort((a, b) => b.cost - a.cost),
    feed,
  }));
}));

/* ========================================================================== */
/* RP-01  Asset category                                                       */
/* ========================================================================== */
router.get('/category', wrap(async (req, res) => {
  const asOf = asOfDate(req);
  const types = await db.assetType.findMany({ orderBy: { name: 'asc' } });
  const assets = await scopedAssets(req);

  const rows = types.map((t) => {
    const own = assets.filter((a) => a.assetTypeId === t.id);
    const dep = own.map((a) => depreciation(a.cost, a.depRate, a.procurementDate, asOf, a.salvageValue));
    return {
      typeId: t.id,
      code: t.code,
      name: t.name,
      rate: Number(t.depRate),
      count: own.length,
      live: own.filter((a) => a.active).length,
      cost: round(own.reduce((s, a) => s + Number(a.cost), 0)),
      accumulated: round(dep.reduce((s, d) => s + d.accumulated, 0)),
      nbv: round(dep.reduce((s, d) => s + d.nbv, 0)),
      annual: round(dep.reduce((s, d) => s + d.annual, 0)),
    };
  }).filter((r) => r.count > 0);

  res.json(rows);
}));

/* ========================================================================== */
/* RP-02  Asset management summary, by business                                */
/* ========================================================================== */
router.get('/summary', wrap(async (req, res) => {
  const asOf = asOfDate(req);
  const ids = allowedIds(req);
  const businesses = await db.business.findMany({
    where: ids ? { id: { in: ids } } : {},
    orderBy: { name: 'asc' },
  });
  const assets = await scopedAssets(req);
  const repairs = await db.activity.findMany({
    // A voided repair never happened, so it must not show up as spend.
    where: { type: 'REPAIR', voidedAt: null, asset: scope(req) },
    include: { asset: { select: { businessId: true } } },
  });

  const rows = businesses.map((b) => {
    const own = assets.filter((a) => a.businessId === b.id);
    const dep = own.map((a) => depreciation(a.cost, a.depRate, a.procurementDate, asOf, a.salvageValue));
    return {
      businessId: b.id,
      name: b.name,
      short: b.short,
      count: own.length,
      live: own.filter((a) => a.active).length,
      repair: own.filter((a) => a.status === 'REPAIR').length,
      retired: own.filter((a) => !a.active).length,
      cost: round(own.reduce((s, a) => s + Number(a.cost), 0)),
      nbv: round(dep.reduce((s, d) => s + d.nbv, 0)),
      serviceSpend: round(
        repairs.filter((r) => r.asset.businessId === b.id).reduce((s, r) => s + Number(r.cost), 0)
      ),
    };
  }).filter((r) => r.count > 0);

  res.json(rows);
}));

/* ========================================================================== */
/* RP-03 / RP-07  Asset master and master detail                               */
/* ========================================================================== */
router.get('/master', wrap(async (req, res) => {
  const asOf = asOfDate(req);
  const rows = await db.asset.findMany({
    where: scope(req),
    orderBy: { code: 'asc' },
    include: {
      assetType: { select: { id: true, code: true, name: true } },
      business: { select: { id: true, short: true, name: true } },
      currentStation: { select: { id: true, name: true } },
      employee: { select: { id: true, name: true, email: true } },
      vendor: { select: { id: true, name: true } },
      approvedBy: { select: { id: true, name: true } },
    },
  });

  res.json(rows.map((a) => {
    const d = depreciation(a.cost, a.depRate, a.procurementDate, asOf, a.salvageValue);
    return plain({
      code: a.code,
      typeId: a.assetTypeId,
      typeName: a.assetType.name,
      typeCode: a.assetType.code,
      businessId: a.businessId,
      businessName: a.business.short,
      stationId: a.currentStationId,
      stationName: a.currentStation.name,
      custodian: a.employee?.name || 'Unassigned',
      custodianEmail: a.employee?.email || '',
      laptopName: a.laptopName,
      vendorName: a.vendor.name,
      approver: a.approvedBy.name,
      voucher: a.procureVoucherNo,
      office: a.officeLocation,
      detail: a.detail,
      procurementDate: a.procurementDate,
      cost: Number(a.cost),
      depRate: Number(a.depRate),
      annual: round(d.annual),
      accum: round(d.accumulated),
      nbv: round(d.nbv),
      status: a.status,
      active: a.active,
    });
  }));
}));

/* ========================================================================== */
/* RP-08  Vendor list                                                          */
/* ========================================================================== */
router.get('/vendors', wrap(async (req, res) => {
  const rows = await db.vendor.findMany({
    where: { active: true },
    include: {
      assets: { select: { cost: true, businessId: true } },
      activities: { select: { cost: true } },
    },
  });

  // Spend counts only against companies this account can see, so a vendor shared
  // across the group shows a different total to each viewer.
  const where = scope(req);
  const visible = !where.businessId
    ? null
    : new Set(typeof where.businessId === 'string' ? [where.businessId] : where.businessId.in);

  res.json(rows.map((v) => {
    const assets = visible ? v.assets.filter((a) => visible.has(a.businessId)) : v.assets;
    const capital = assets.reduce((s, a) => s + Number(a.cost), 0);
    const service = v.activities.reduce((s, a) => s + Number(a.cost), 0);
    return {
      id: v.id, name: v.name, description: v.description, contact: v.contact,
      ntn: v.ntn, address: v.address,
      assets: assets.length, jobs: v.activities.length,
      capital: round(capital), service: round(service), total: round(capital + service),
    };
  }).sort((a, b) => b.total - a.total));
}));

/* ========================================================================== */
/* RP-09  Station and location                                                 */
/* ========================================================================== */
router.get('/stations', wrap(async (req, res) => {
  const asOf = asOfDate(req);
  const rows = await db.station.findMany({
    where: { active: true, ...scope(req) },
    include: {
      business: { select: { id: true, short: true, name: true } },
      assetsHere: { select: { cost: true, depRate: true, procurementDate: true, salvageValue: true, active: true } },
      _count: { select: { movementsTo: true } },
    },
  });

  res.json(rows.map((s) => {
    const dep = s.assetsHere.map((a) => depreciation(a.cost, a.depRate, a.procurementDate, asOf, a.salvageValue));
    return {
      id: s.id, name: s.name, type: s.type, city: s.city, address: s.address,
      businessId: s.businessId, businessName: s.business.short,
      count: s.assetsHere.length,
      live: s.assetsHere.filter((a) => a.active).length,
      movesIn: s._count.movementsTo,
      cost: round(s.assetsHere.reduce((x, a) => x + Number(a.cost), 0)),
      nbv: round(dep.reduce((x, d) => x + d.nbv, 0)),
    };
  }).sort((a, b) => b.nbv - a.nbv));
}));

export default router;