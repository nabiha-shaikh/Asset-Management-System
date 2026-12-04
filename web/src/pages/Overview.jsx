import { Link } from 'react-router-dom';
import { useResource } from '../lib/useResource.js';
import { useScope } from '../components/Shell.jsx';
import { Card, ErrorState, HintBox, Icon, Loading, PageHead, Pill } from '../components/ui.jsx';
import { ACTIVITY_TONE, CUR, fdate, money, titleCase } from '../lib/format.js';

export default function Overview() {
  const { business } = useScope();
  const { data, loading, error, reload } = useResource('/reports/overview', { business });

  if (loading) return <Loading label="Loading the register" />;
  if (error) return <ErrorState error={error} onRetry={reload} />;

  const { totals: t, byCategory, feed } = data;
  const maxCost = Math.max(1, ...byCategory.map((c) => c.cost));

  const kpis = [
    ['Assets in service', t.liveCount, `${t.liveCount} of ${t.assetCount} records active`, 'var(--prussian)'],
    ['Under repair', t.underRepair, t.underRepair ? 'Awaiting return to service' : 'Nothing in the workshop', 'var(--warn)'],
    ['Retired this register', t.retired, 'Sold, scrapped or disposed', 'var(--mute)'],
  ];

  return (
    <div>
      <PageHead
        eyebrow="Fixed asset register"
        title="Where the register stands today"
        description="Every figure below is calculated by the API from the assets currently on the register. Straight line depreciation, taken from each asset's procurement date."
      />

      <div className="kpis">
        {kpis.map(([k, v, s, accent]) => (
          <div className="kpi" key={k} style={{ '--accent': accent }}>
            <div className="k">{k}</div>
            <div className="v">{v}</div>
            <div className="s">{s}</div>
          </div>
        ))}
      </div>

      <div className="split">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <Card
            title="Value by asset category"
            sub="Bar length is gross cost. The darker segment is net book value still carried."
            right={<Link className="btn btn-sm" to="/reports/category">Open report</Link>}
          >
            {byCategory.length ? (
              <div className="bars">
                {byCategory.map((c) => {
                  const pct = (c.cost / maxCost) * 100;
                  const nbvPct = c.cost ? (c.nbv / c.cost) * 100 : 0;
                  return (
                    <div className="bar-row" key={c.name}>
                      <div className="lbl">{c.name}</div>
                      <div className="bar-track">
                        <div
                          className="bar-fill"
                          style={{
                            width: `${pct}%`,
                            background: `linear-gradient(90deg, var(--prussian) 0%, var(--prussian) ${nbvPct}%, var(--prussian-300) ${nbvPct}%)`,
                          }}
                        />
                      </div>
                      <div className="amt">{money(c.cost)}</div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div style={{ padding: '22px 0', textAlign: 'center', color: 'var(--ink-3)', fontSize: 12.5 }}>
                No assets in service for this scope.
              </div>
            )}
          </Card>

          <div className="card">
            <div className="card-head">
              <div>
                <h3>Recent activity</h3>
                <div className="sub">Latest entries across repair, movement and disposal.</div>
              </div>
            </div>
            <div className="feed">
              {feed.map((e, i) => {
                const tone = ACTIVITY_TONE[e.kind] || 'info';
                return (
                  <div className="feed-item" key={i}>
                    <div className="feed-ico" style={{ background: `var(--${tone}-tint)`, color: `var(--${tone})` }}>
                      <Icon.trans />
                    </div>
                    <div className="feed-body">
                      <div className="t">
                        <b className="mono" style={{ color: 'var(--prussian)' }}>{e.code}</b> · {e.text}
                      </div>
                      <div className="m">
                        <Pill tone={tone}>{titleCase(e.kind)}</Pill>
                        <span>{fdate(e.date)}</span>
                        <span>Approved by {e.who}</span>
                        {e.amount > 0 && <span className="mono">{CUR} {money(e.amount)}</span>}
                      </div>
                    </div>
                  </div>
                );
              })}
              {!feed.length && (
                <div style={{ padding: 22, textAlign: 'center', color: 'var(--ink-3)', fontSize: 12.5 }}>
                  No transactions recorded yet.
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="ctx">
          <Card title="Needs a look">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <HintBox>
                <b>
                  {t.fullyDepreciatedLive} asset{t.fullyDepreciatedLive === 1 ? ' is' : 's are'} fully depreciated
                </b>{' '}
                but still marked in service. They carry no book value, so verify they are still physically
                present before the next audit.
              </HintBox>
              {t.underRepair > 0 && (
                <HintBox tone="info">
                  <b>{t.underRepair} asset{t.underRepair === 1 ? '' : 's'} under repair.</b>{' '}
                  Depreciation keeps running while an asset is in the workshop.
                </HintBox>
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
