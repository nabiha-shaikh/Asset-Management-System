export const CUR = 'PKR';

export const money = (n) =>
  n == null || Number.isNaN(Number(n))
    ? '—'
    : new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Math.round(Number(n)));

export const money2 = (n) =>
  n == null || Number.isNaN(Number(n))
    ? '—'
    : new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n));

export const fdate = (d) =>
  !d
    ? '—'
    : new Date(String(d).slice(0, 10) + 'T00:00:00').toLocaleDateString('en-GB', {
        day: '2-digit', month: 'short', year: 'numeric',
      });

export const today = () => new Date().toISOString().slice(0, 10);

export const STATUS = {
  ACTIVE:   { label: 'In service',   cls: 'ok' },
  IDLE:     { label: 'Idle / store', cls: 'mute' },
  REPAIR:   { label: 'Under repair', cls: 'warn' },
  TRANSIT:  { label: 'In transit',   cls: 'info' },
  SOLD:     { label: 'Sold',         cls: 'violet' },
  SCRAPPED: { label: 'Scrapped',     cls: 'danger' },
  DISPOSED: { label: 'Disposed',     cls: 'mute' },
};

export const ACTIVITY_TONE = { REPAIR: 'warn', SELL: 'violet', SCRAP: 'danger', MOVEMENT: 'info', DISPOSAL: 'mute' };

export const titleCase = (s) =>
  String(s || '').toLowerCase().replace(/(^|[\s/])\w/g, (c) => c.toUpperCase());
