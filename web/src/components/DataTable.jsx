import { useMemo, useState } from 'react';
import { CUR } from '../lib/format.js';
import { EmptyState, ErrorState, Icon, Loading, useToast } from './ui.jsx';

/**
 * One table component behind every listing and every report.
 *
 * columns: { key, label, cls, render(row), csv(row), sortValue(row), total, sortable }
 * filters: { id, label, options: [{value,label}], get(row) }
 * groupBy: (row) => string
 */
export function DataTable({
  title,
  sub,
  columns,
  rows = [],
  loading,
  error,
  onRetry,
  filters = [],
  searchKeys,
  groupBy,
  defaultSort,
  defaultDir = 'asc',
  empty,
  scopeLabel,
}) {
  const toast = useToast();
  const [sort, setSort] = useState(defaultSort || null);
  const [dir, setDir] = useState(defaultDir);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState({});

  const visible = useMemo(() => {
    let out = rows;

    for (const f of filters) {
      const v = picked[f.id];
      if (v) out = out.filter((r) => String(f.get(r)) === String(v));
    }

    if (query && searchKeys) {
      const q = query.toLowerCase();
      out = out.filter((r) => searchKeys.some((k) => String(r[k] ?? '').toLowerCase().includes(q)));
    }

    if (sort) {
      const col = columns.find((c) => c.key === sort);
      out = [...out].sort((a, b) => {
        const x = col?.sortValue ? col.sortValue(a) : a[sort];
        const y = col?.sortValue ? col.sortValue(b) : b[sort];
        if (typeof x === 'number' && typeof y === 'number') return dir === 'asc' ? x - y : y - x;
        const sx = String(x ?? '').toLowerCase();
        const sy = String(y ?? '').toLowerCase();
        return dir === 'asc' ? sx.localeCompare(sy) : sy.localeCompare(sx);
      });
    }

    return out;
  }, [rows, filters, picked, query, searchKeys, sort, dir, columns]);

  const totals = useMemo(() => {
    const out = {};
    for (const c of columns) {
      if (c.total) out[c.key] = visible.reduce((s, r) => s + (Number(r[c.key]) || 0), 0);
    }
    return out;
  }, [visible, columns]);

  const grouped = useMemo(() => {
    if (!groupBy) return null;
    const map = new Map();
    for (const r of visible) {
      const k = groupBy(r);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(r);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [visible, groupBy]);

  function toggleSort(key, sortable) {
    if (sortable === false) return;
    if (sort === key) setDir(dir === 'asc' ? 'desc' : 'asc');
    else { setSort(key); setDir('asc'); }
  }

  function exportCsv() {
    const lines = [columns.map((c) => quote(c.label)).join(',')];
    for (const r of visible) {
      lines.push(columns.map((c) => quote(c.csv ? c.csv(r) : r[c.key])).join(','));
    }
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast('Export ready', `${visible.length} rows written to CSV.`);
  }

  const resetFilters = () => { setPicked({}); setQuery(''); };

  return (
    <div className="card">
      <div className="card-head">
        <div>
          <h3>{title}</h3>
          {sub && <div className="sub">{sub}</div>}
        </div>
        <div className="right">
          <button className="btn btn-sm" onClick={exportCsv} disabled={!visible.length}>
            <Icon.down /> Export CSV
          </button>
          <button className="btn btn-sm" onClick={() => window.print()}>
            <Icon.print /> Print
          </button>
        </div>
      </div>

      {(filters.length > 0 || searchKeys) && (
        <div className="toolbar">
          {searchKeys && (
            <input
              className="tsearch" type="search" placeholder="Search this report"
              value={query} onChange={(e) => setQuery(e.target.value)}
            />
          )}
          {filters.map((f) => (
            <select
              key={f.id} className="filter" value={picked[f.id] || ''}
              onChange={(e) => setPicked((cur) => ({ ...cur, [f.id]: e.target.value }))}
            >
              <option value="">{f.label}</option>
              {f.options.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          ))}
          <div className="grow" />
          <button className="btn btn-sm btn-ghost" onClick={resetFilters}>Reset filters</button>
        </div>
      )}

      {loading ? (
        <Loading label="Loading the report" />
      ) : error ? (
        <ErrorState error={error} onRetry={onRetry} />
      ) : !visible.length ? (
        <EmptyState
          title={empty?.title || 'Nothing to show yet'}
          body={empty?.body || 'Adjust the filters, or add a record to see it listed here.'}
          action={empty?.action}
        />
      ) : (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                {columns.map((c) => (
                  <th
                    key={c.key}
                    className={[c.cls, c.sortable === false ? 'no-sort' : '', sort === c.key ? 'sorted' : ''].filter(Boolean).join(' ')}
                    onClick={() => toggleSort(c.key, c.sortable)}
                  >
                    {c.label}
                    {c.sortable !== false && <span className="arrow">{dir === 'asc' ? '▲' : '▼'}</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {grouped
                ? grouped.map(([name, list]) => (
                    <Group key={name} name={name} list={list} columns={columns} />
                  ))
                : visible.map((r, i) => <Row key={r.id || r.code || i} row={r} columns={columns} />)}

              {Object.keys(totals).length > 0 && (
                <tr className="total-row">
                  {columns.map((c, i) => (
                    <td key={c.key} className={c.cls}>
                      {i === 0
                        ? `Total · ${visible.length} records`
                        : c.total
                          ? (c.renderTotal ? c.renderTotal(totals[c.key]) : Math.round(totals[c.key]).toLocaleString('en-US'))
                          : ''}
                    </td>
                  ))}
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {!loading && !error && visible.length > 0 && (
        <div className="tbl-foot">
          <span>
            {visible.length} record{visible.length === 1 ? '' : 's'}
            {scopeLabel ? ` · ${scopeLabel}` : ''}
          </span>
          <div className="right"><span style={{ fontSize: 11 }}>Amounts in {CUR}</span></div>
        </div>
      )}
    </div>
  );
}

function Group({ name, list, columns }) {
  return (
    <>
      <tr className="group-row">
        <td colSpan={columns.length}>
          {name}{' '}
          <span style={{ fontWeight: 400, color: 'var(--ink-3)', fontFamily: "'IBM Plex Mono', monospace", fontSize: 11 }}>
            · {list.length}
          </span>
        </td>
      </tr>
      {list.map((r, i) => <Row key={r.id || r.code || i} row={r} columns={columns} />)}
    </>
  );
}

const Row = ({ row, columns }) => (
  <tr>
    {columns.map((c) => (
      <td key={c.key} className={c.cls}>
        {c.render ? c.render(row) : (row[c.key] ?? '—')}
      </td>
    ))}
  </tr>
);

function quote(v) {
  const s = String(v ?? '').replace(/<[^>]*>/g, '').replace(/"/g, '""');
  return /[",\n]/.test(s) ? `"${s}"` : s;
}
