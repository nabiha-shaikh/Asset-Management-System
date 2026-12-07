import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { STATUS } from '../lib/format.js';

/* ========================================================================== */
/* Icons                                                                       */
/* ========================================================================== */
const s = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' };

export const Icon = {
  home: (p) => <svg width="15" height="15" viewBox="0 0 24 24" {...s} strokeWidth={1.9} {...p}><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h14V9.5" /></svg>,
  master: (p) => <svg width="15" height="15" viewBox="0 0 24 24" {...s} strokeWidth={1.9} {...p}><ellipse cx="12" cy="5.5" rx="8" ry="3" /><path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13" /><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></svg>,
  trans: (p) => <svg width="15" height="15" viewBox="0 0 24 24" {...s} strokeWidth={1.9} {...p}><path d="M3 7h13l-3-3" /><path d="M21 17H8l3 3" /></svg>,
  report: (p) => <svg width="15" height="15" viewBox="0 0 24 24" {...s} strokeWidth={1.9} {...p}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9.5h18M9 9.5V20M15 9.5V20" /></svg>,
  chev: (p) => <svg className="chev" width="12" height="12" viewBox="0 0 24 24" {...s} strokeWidth={2.6} {...p}><path d="M9 6l6 6-6 6" /></svg>,
  plus: (p) => <svg width="14" height="14" viewBox="0 0 24 24" {...s} strokeWidth={2.4} {...p}><path d="M12 5v14M5 12h14" /></svg>,
  down: (p) => <svg width="14" height="14" viewBox="0 0 24 24" {...s} {...p}><path d="M12 3v13" /><path d="M7 12l5 5 5-5" /><path d="M4 21h16" /></svg>,
  print: (p) => <svg width="14" height="14" viewBox="0 0 24 24" {...s} {...p}><path d="M6 9V3h12v6" /><rect x="3" y="9" width="18" height="8" rx="2" /><path d="M6 15h12v6H6z" /></svg>,
  box: (p) => <svg width="18" height="18" viewBox="0 0 24 24" {...s} strokeWidth={1.8} {...p}><path d="M21 8 12 3 3 8v8l9 5 9-5z" /><path d="M3 8l9 5 9-5M12 13v8" /></svg>,
  info: (p) => <svg width="14" height="14" viewBox="0 0 24 24" {...s} strokeWidth={2.2} {...p}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 7.5v.5" /></svg>,
  check: (p) => <svg width="14" height="14" viewBox="0 0 24 24" {...s} strokeWidth={2.6} {...p}><path d="M20 6 9 17l-5-5" /></svg>,
  x: (p) => <svg width="14" height="14" viewBox="0 0 24 24" {...s} strokeWidth={2.6} {...p}><path d="M18 6 6 18M6 6l12 12" /></svg>,
  search: (p) => <svg width="14" height="14" viewBox="0 0 24 24" {...s} strokeWidth={2.4} {...p}><circle cx="11" cy="11" r="7" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>,
  menu: (p) => <svg width="17" height="17" viewBox="0 0 24 24" {...s} {...p}><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="18" x2="21" y2="18" /></svg>,
  sun: (p) => <svg width="15" height="15" viewBox="0 0 24 24" {...s} {...p}><circle cx="12" cy="12" r="4.5" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>,
  settings: (p) => <svg width="15" height="15" viewBox="0 0 24 24" {...s} {...p}><circle cx="12" cy="12" r="3" /><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a7.8 7.8 0 0 1-1.5.9l-.3 1.8h-2.8l-.3-1.8a7.8 7.8 0 0 1-1.5-.9l-1.7.7-1.4-2.4 1.4-1.1a7 7 0 0 1 0-1.8l-1.4-1.1 1.4-2.4 1.7.7a7.8 7.8 0 0 1 1.5-.9l.3-1.8h2.8l.3 1.8a7.8 7.8 0 0 1 1.5.9l1.7-.7 1.4 2.4-1.4 1.1a7 7 0 0 1 0 1.8Z" /></svg>,
  lock: (p) => <svg width="15" height="15" viewBox="0 0 24 24" {...s} strokeWidth={1.9} {...p}><rect x="4" y="10.5" width="16" height="10.5" rx="2" /><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5" /></svg>,
  out: (p) => <svg width="15" height="15" viewBox="0 0 24 24" {...s} {...p}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></svg>,
};

/* ========================================================================== */
/* Toasts                                                                      */
/* ========================================================================== */
const ToastContext = createContext(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);

  const push = useCallback((title, sub, isError = false) => {
    const id = Math.random().toString(36).slice(2);
    setItems((cur) => [...cur, { id, title, sub, isError }]);
    setTimeout(() => setItems((cur) => cur.filter((t) => t.id !== id)), 4000);
  }, []);

  const value = useMemo(() => push, [push]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-wrap">
        {items.map((t) => (
          <div key={t.id} className={'toast' + (t.isError ? ' err' : '')}>
            <div style={{ color: t.isError ? 'var(--danger)' : 'var(--ok)', marginTop: 1 }}>
              {t.isError ? <Icon.x /> : <Icon.check />}
            </div>
            <div>
              <div className="tt">{t.title}</div>
              {t.sub && <div className="ts">{t.sub}</div>}
            </div>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/* ========================================================================== */
/* Small building blocks                                                       */
/* ========================================================================== */
export function PageHead({ eyebrow, title, description, children }) {
  return (
    <div className="page-head">
      <div className="ttl">
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      <div className="page-actions">{children}</div>
    </div>
  );
}

export function Card({ title, sub, right, children, footer, className = '' }) {
  return (
    <div className={'card ' + className}>
      {(title || right) && (
        <div className="card-head">
          <div>
            {title && <h3>{title}</h3>}
            {sub && <div className="sub">{sub}</div>}
          </div>
          {right && <div className="right">{right}</div>}
        </div>
      )}
      {children && <div className="card-body">{children}</div>}
      {footer && <div className="card-foot">{footer}</div>}
    </div>
  );
}

export const Pill = ({ tone = 'info', children }) => (
  <span className={'pill ' + tone}>
    <span className="dot" />
    {children}
  </span>
);

export function StatusPill({ status }) {
  const meta = STATUS[status] || STATUS.ACTIVE;
  return <Pill tone={meta.cls}>{meta.label}</Pill>;
}

export function StatStrip({ items }) {
  return (
    <div className="stat-strip">
      {items.map(([k, v]) => (
        <div className="s" key={k}>
          <div className="k">{k}</div>
          <div className="v">{v}</div>
        </div>
      ))}
    </div>
  );
}

export function HintBox({ tone, children }) {
  const style = tone === 'info'
    ? { background: 'var(--info-tint)', borderColor: 'var(--info)' }
    : tone === 'ok'
      ? { background: 'var(--ok-tint)', borderColor: 'var(--ok)' }
      : undefined;
  return (
    <div className="hint-box" style={style}>
      <span className="hi" style={tone ? { color: `var(--${tone})` } : undefined}><Icon.info /></span>
      <div>{children}</div>
    </div>
  );
}

export function EmptyState({ title, body, action }) {
  return (
    <div className="empty">
      <div className="ico"><Icon.box /></div>
      <h4>{title}</h4>
      <p>{body}</p>
      {action}
    </div>
  );
}

export function Loading({ label = 'Loading' }) {
  return (
    <div className="empty">
      <div className="ico"><Icon.box /></div>
      <h4>{label}</h4>
      <p>One moment.</p>
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  return (
    <div className="empty">
      <div className="ico" style={{ color: 'var(--danger)' }}><Icon.x /></div>
      <h4>That did not load</h4>
      <p>{error?.message || 'The server did not respond.'}</p>
      {onRetry && <button className="btn btn-primary" onClick={onRetry}>Try again</button>}
    </div>
  );
}
