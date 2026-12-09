import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../api.js';
import { Icon, useToast } from './ui.jsx';

const EMPTY = {
  userName: '',
  laptopPassword: '',
  cmsPassword: '',
  hrmsPassword: '',
  note: '',
};

const SECRET_FIELDS = [
  ['laptopPassword', 'User Password'],
  ['cmsPassword', 'CMS password'],
  ['hrmsPassword', 'HRMS password'],
];

export function AssetCredentialsForm({ row, onSaved }) {
  const toast = useToast();
  const [values, setValues] = useState(EMPTY);
  const [visible, setVisible] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const saved = await api.get(`/credentials/${encodeURIComponent(row.code)}`);
      setValues({ ...EMPTY, ...saved });
    } catch (err) {
      setError(err.message || 'Could not load credentials.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api.get(`/credentials/${encodeURIComponent(row.code)}`)
      .then((saved) => {
        if (active) setValues({ ...EMPTY, ...saved });
      })
      .catch((err) => {
        if (active) setError(err.message || 'Could not load credentials.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [row.code]);

  const setField = (name, value) => setValues((current) => ({ ...current, [name]: value }));

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.patch(`/credentials/${encodeURIComponent(row.code)}`, values);
      toast('Credentials saved', `Encrypted credentials saved for ${row.code}.`);
      await onSaved?.();
    } catch (err) {
      toast('Could not save credentials', err.message, true);
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <p className="sub">Loading secure fields…</p>;

  if (error) {
    return (
      <div>
        <p className="msg">{error}</p>
        <button className="btn" type="button" onClick={load}>Try again</button>
      </div>
    );
  }

  return (
    <form onSubmit={save}>
      <p className="sub" style={{ margin: '0 0 14px' }}>
        These values are encrypted in the database and only available to administrators.
        Password inputs are masked; use Show only when needed.
      </p>
      <div className="field" style={{ marginBottom: 12 }}>
        <label htmlFor="credential-userName">User Name</label>
        <input
          id="credential-userName"
          className="ctrl"
          type="text"
          maxLength={500}
          autoComplete="username"
          value={values.userName}
          onChange={(e) => setField('userName', e.target.value)}
        />
      </div>
      {SECRET_FIELDS.map(([name, label]) => (
        <div className="field" key={name} style={{ marginBottom: 12 }}>
          <label htmlFor={`credential-${name}`}>{label}</label>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              id={`credential-${name}`}
              className="ctrl"
              type={visible[name] ? 'text' : 'password'}
              maxLength={500}
              autoComplete="new-password"
              value={values[name]}
              onChange={(e) => setField(name, e.target.value)}
            />
            <button
              className="btn"
              type="button"
              onClick={() => setVisible((current) => ({ ...current, [name]: !current[name] }))}
              aria-label={`${visible[name] ? 'Hide' : 'Show'} ${label}`}
            >
              {visible[name] ? 'Hide' : 'Show'}
            </button>
          </div>
        </div>
      ))}
      <div className="field" style={{ marginBottom: 14 }}>
        <label htmlFor="credential-note">Note</label>
        <textarea
          id="credential-note"
          className="ctrl"
          rows={4}
          maxLength={4000}
          value={values.note}
          onChange={(e) => setField('note', e.target.value)}
          placeholder="Additional access details"
        />
      </div>
      <div className="right">
        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Save encrypted credentials'}
        </button>
      </div>
    </form>
  );
}

export function AssetCredentialsAction({ code }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    const closeOnEscape = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.body.style.overflow = '';
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  return (
    <>
      <button className="btn btn-sm" type="button" onClick={() => setOpen(true)}>
        Credentials
      </button>
      {open && createPortal(
        <div className="modal-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div className="modal" role="dialog" aria-modal="true" aria-label={`Credentials for ${code}`}>
            <div className="modal-head">
              <div>
                <div className="eyebrow">{code}</div>
                <h3>Manage credentials</h3>
                <div className="sub" style={{ fontSize: 11.5, color: 'var(--ink-3)', marginTop: 2 }}>
                  Encrypted in the database; administrator access only.
                </div>
              </div>
              <button className="icon-btn" type="button" onClick={() => setOpen(false)} aria-label="Close">
                <Icon.x />
              </button>
            </div>
            <div className="modal-body">
              <AssetCredentialsForm row={{ code }} />
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
