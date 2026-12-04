import { depreciation } from '../lib/depreciation.js';
import { CUR, money2 } from '../lib/format.js';
import { Card } from './ui.jsx';

/**
 * Preview of the schedule for values the user has typed but not yet saved.
 * The dashed marker is today, so it is obvious at a glance how much life is left.
 */
export function DepreciationCard({ cost, rate, from }) {
  const c = Number(cost) || 0;
  const r = Number(rate) || 0;

  if (!c || !r) {
    return (
      <Card title="Depreciation preview" sub="Straight line, from the procurement date">
        <div className="dep-rows">
          <div className="dep-row">
            <span className="k">Enter a cost and rate to preview the schedule.</span>
          </div>
        </div>
      </Card>
    );
  }

  const d = depreciation(c, r, from);
  const life = Math.min(d.lifeYears, 40);

  const points = Array.from({ length: 41 }, (_, i) => {
    const year = (life * i) / 40;
    const value = Math.max(0, c - (c * r / 100) * year);
    return [(260 * i) / 40, 52 - (value / c) * 46];
  });
  const line = points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const nowX = Math.min(260, (260 * d.heldYears) / life);
  const nowY = 52 - (d.nbv / c) * 46;

  const end = new Date(from || new Date());
  end.setFullYear(end.getFullYear() + Math.ceil(d.lifeYears));

  const rows = [
    ['Cost', money2(d.cost)],
    ['Annual charge', money2(d.annual)],
    ['Monthly charge', money2(d.monthly)],
    ['Held for', `${d.heldYears.toFixed(2)} years`],
    ['Accumulated', money2(d.accumulated)],
  ];

  return (
    <Card title="Depreciation preview" sub="Straight line, from the procurement date">
      <div className="dep-rows">
        {rows.map(([k, v]) => (
          <div className="dep-row" key={k}>
            <span className="k">{k}</span>
            <span className="v">{k === 'Held for' ? v : `${CUR} ${v}`}</span>
          </div>
        ))}
        <div className="dep-row total">
          <span className="k">Net book value</span>
          <span className="v">{CUR} {money2(d.nbv)}</span>
        </div>
      </div>

      <svg className="spark" viewBox="0 0 260 56" preserveAspectRatio="none">
        <polygon points={`0,52 ${line} 260,52`} fill="var(--prussian-tint)" />
        <polyline points={line} fill="none" stroke="var(--prussian)" strokeWidth="2" strokeLinejoin="round" />
        <line x1={nowX} y1="2" x2={nowX} y2="52" stroke="var(--tag)" strokeWidth="2" strokeDasharray="3 3" />
        <circle cx={nowX} cy={nowY} r="3.5" fill="var(--tag)" stroke="var(--surface)" strokeWidth="1.5" />
      </svg>

      <div className="dep-note">
        {d.fullyDepreciated
          ? 'Already fully depreciated. It carries no book value but stays on the register until disposed.'
          : `Reaches zero book value around ${end.getFullYear()}. The dashed line marks today.`}
      </div>
    </Card>
  );
}
