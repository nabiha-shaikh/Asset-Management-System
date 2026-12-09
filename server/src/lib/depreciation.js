/**
 * Straight line depreciation, charged from the procurement date.
 *
 * Every figure the register reports is derived here, so the API and the UI
 * agree by construction. Keep this file free of Prisma or DOM imports — it is
 * imported by both the server and the browser bundle.
 */
const MS_PER_YEAR = 365.25 * 24 * 3600 * 1000;

export function yearsBetween(from, to) {
  if (!from) return 0;
  return (new Date(to) - new Date(from)) / MS_PER_YEAR;
}

/**
 * @param {number} cost      original cost
 * @param {number} ratePct   annual percentage, e.g. 33.3
 * @param {string|Date} from procurement date
 * @param {string|Date} asOf valuation date, defaults to today
 * @param {number} salvage   residual value the asset never falls below
 */
export function depreciation(cost, ratePct, from, asOf = new Date(), salvage = 0) {
  cost = Number(cost) || 0;
  ratePct = Number(ratePct) || 0;
  salvage = Number(salvage) || 0;

  const held = Math.max(0, yearsBetween(from, asOf));
  const annual = cost * (ratePct / 100);
  const depreciable = Math.max(0, cost - salvage);

  let accumulated = Math.min(annual * held, depreciable);
  const nbv = cost - accumulated;
  const lifeYears = ratePct > 0 ? (depreciable / annual) : Infinity;

  return {
    cost,
    salvage,
    annual,
    monthly: annual / 12,
    heldYears: held,
    lifeYears,
    accumulated,
    nbv,
    fullyDepreciated: nbv - salvage <= 0.005,
  };
}

/** Sum NBV across a list of assets that already carry cost/depRate/procurementDate. */
export function totalNbv(assets, asOf = new Date()) {
  return assets.reduce(
    (sum, a) => sum + depreciation(a.cost, a.depRate, a.procurementDate, asOf, a.salvageValue).nbv,
    0
  );
}
