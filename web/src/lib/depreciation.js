/**
 * Mirror of server/src/lib/depreciation.js.
 *
 * Used only to preview values the user has typed but not yet saved. Anything
 * already on the register is displayed from the figures the API returns, so the
 * two can never disagree on a saved record.
 */
const MS_PER_YEAR = 365.25 * 24 * 3600 * 1000;

export const yearsBetween = (from, to) => (new Date(to) - new Date(from)) / MS_PER_YEAR;

export function depreciation(cost, ratePct, from, asOf = new Date(), salvage = 0) {
  cost = Number(cost) || 0;
  ratePct = Number(ratePct) || 0;
  salvage = Number(salvage) || 0;

  const held = Math.max(0, yearsBetween(from || new Date(), asOf));
  const annual = cost * (ratePct / 100);
  const depreciable = Math.max(0, cost - salvage);
  const accumulated = Math.min(annual * held, depreciable);

  return {
    cost,
    annual,
    monthly: annual / 12,
    heldYears: held,
    lifeYears: ratePct > 0 ? depreciable / annual : Infinity,
    accumulated,
    nbv: cost - accumulated,
    fullyDepreciated: cost - accumulated - salvage <= 0.005,
  };
}
