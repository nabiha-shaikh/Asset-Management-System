import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '../api.js';
import { useToast } from './ui.jsx';

/**
 * Schema-driven form.
 *
 * A field is:
 *   { name, label, type, required, options, span, placeholder, hint,
 *     prefix, suffix, mono, optional, validate(value, values) }
 *
 * type: text | email | password | tel | textarea | number | money | percent |
 *       date | select | seg | divider
 *
 * Client validation catches the obvious cases so the user gets an answer
 * immediately. The server validates again and returns { fields: {...} }, which
 * is merged into the same error state, so a rule only has to exist in one place
 * to be enforced.
 */
export function Form({
  fields,
  initial = {},
  cardTitle,
  cardSub,
  submitLabel = 'Create',
  footNote = 'Fields marked * are required.',
  onSubmit,
  onChange,
  resetOnSuccess = true,
}) {
  const [values, setValues] = useState(() => ({ ...initial }));
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const real = useMemo(() => fields.filter((f) => f.type !== 'divider'), [fields]);

  useEffect(() => { onChange?.(values, { setValue }); /* eslint-disable-next-line */ }, [values]);

  const setValue = useCallback((name, value) => {
    setValues((cur) => (cur[name] === value ? cur : { ...cur, [name]: value }));
    setErrors((cur) => (cur[name] ? { ...cur, [name]: undefined } : cur));
  }, []);

  function validate() {
    const next = {};
    for (const f of real) {
      const v = values[f.name];
      if (f.required && (v === '' || v === undefined || v === null)) {
        next[f.name] = f.reqMsg || 'Enter a value to continue.';
        continue;
      }
      if (f.validate) {
        const msg = f.validate(v, values);
        if (msg) next[f.name] = msg;
      }
    }
    setErrors(next);
    const first = Object.keys(next)[0];
    if (first) document.getElementById('f_' + first)?.focus();
    return Object.keys(next).length === 0;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (busy) return;
    if (!validate()) {
      toast('Check the highlighted fields', 'Some required details are missing.', true);
      return;
    }

    setBusy(true);
    try {
      await onSubmit(values, { setValues, setErrors });
      if (resetOnSuccess) setValues({ ...initial });
      setErrors({});
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields || {}).length) {
        setErrors(err.fields);
        toast(err.message, 'The server rejected some of the values.', true);
        document.getElementById('f_' + Object.keys(err.fields)[0])?.focus();
      } else {
        toast('Could not save', err?.message || 'Try again in a moment.', true);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card" noValidate onSubmit={handleSubmit}>
      <div className="card-head">
        <div>
          <h3>{cardTitle}</h3>
          {cardSub && <div className="sub">{cardSub}</div>}
        </div>
      </div>

      <div className="card-body">
        <div className="form-grid">
          {fields.map((f, i) =>
            f.type === 'divider' ? (
              <div className="fieldset-label" key={'d' + i}>
                <span className="eyebrow">{f.label}</span>
              </div>
            ) : (
              <Field
                key={f.name}
                field={f}
                value={values[f.name] ?? ''}
                error={errors[f.name]}
                onChange={setValue}
                values={values}
              />
            )
          )}
        </div>
      </div>

      <div className="card-foot">
        <span style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>{footNote}</span>
        <div className="right">
          <button type="button" className="btn" onClick={() => { setValues({ ...initial }); setErrors({}); }}>
            Clear form
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Saving…' : submitLabel}
          </button>
        </div>
      </div>
    </form>
  );
}

function Field({ field: f, value, error, onChange, values }) {
  const id = 'f_' + f.name;
  const span = f.span === 3 ? ' f-span3' : f.span === 2 ? ' f-span2' : '';
  const options = typeof f.options === 'function' ? f.options(values) : f.options;

  const control = (() => {
    if (f.type === 'logo') {
      return <LogoField id={id} value={value} onChange={(v) => onChange(f.name, v)} />;
    }
    if (f.type === 'multi') {
      const chosen = Array.isArray(value) ? value : [];
      const toggle = (v) =>
        onChange(f.name, chosen.includes(v) ? chosen.filter((x) => x !== v) : [...chosen, v]);
      return (
        <div className="multi" id={id}>
          {!(options || []).length && <div className="multi-empty">Nothing to choose from.</div>}
          {(options || []).map((o) => (
            <label key={o.value} className={'multi-item' + (chosen.includes(o.value) ? ' on' : '')}>
              <input type="checkbox" checked={chosen.includes(o.value)} onChange={() => toggle(o.value)} />
              <span>{o.label}</span>
            </label>
          ))}
        </div>
      );
    }

    if (f.type === 'textarea') {
      return (
        <textarea
          className="ctrl" id={id} name={f.name} placeholder={f.placeholder || ''}
          value={value} onChange={(e) => onChange(f.name, e.target.value)}
        />
      );
    }

    if (f.type === 'select') {
      return (
        <select
          className="ctrl" id={id} name={f.name} value={value}
          disabled={f.disabled}
          onChange={(e) => onChange(f.name, e.target.value)}
        >
          <option value="">{f.placeholder || 'Select'}</option>
          {(options || []).map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      );
    }

    if (f.type === 'seg') {
      return (
        <div className="seg" id={id}>
          {options.map((o) => (
            <button
              key={o.value} type="button" data-tone={o.tone || ''}
              className={String(o.value) === String(value) ? 'on' : ''}
              onClick={() => onChange(f.name, o.value)}
            >
              {o.label}
            </button>
          ))}
        </div>
      );
    }

    const inputType = f.type === 'date' ? 'date'
      : ['number', 'money', 'percent'].includes(f.type) ? 'number'
        : ['email', 'password', 'tel'].includes(f.type) ? f.type
          : 'text';

    const input = (
      <input
        className={'ctrl' + (f.mono ? ' mono' : '')}
        id={id} name={f.name} type={inputType}
        step={f.type === 'percent' ? '0.1' : f.type === 'money' ? '1' : undefined}
        maxLength={f.maxLength}
        max={f.type === 'date' && f.noFuture ? new Date().toISOString().slice(0, 10) : undefined}
        placeholder={f.placeholder || ''}
        autoComplete={f.type === 'password' ? 'new-password' : undefined}
        readOnly={f.readOnly}
        disabled={f.disabled}
        value={value}
        onChange={(e) => onChange(f.name, e.target.value)}
        onKeyDown={f.noEnter ? (e) => {
          // QR code scanners press Enter after the code. Move to the next field
          // instead of submitting a half-filled form.
          if (e.key !== 'Enter') return;
          e.preventDefault();
          const all = Array.from(e.currentTarget.form?.querySelectorAll('input, select, textarea, button') || [])
            .filter((el) => !el.disabled && el.type !== 'hidden');
          const next = all[all.indexOf(e.currentTarget) + 1];
          next?.focus();
        } : undefined}
      />
    );

    if (f.prefix || f.suffix) {
      return (
        <div className={'ctrl-prefix' + (f.suffix ? ' has-sfx' : '')}>
          {f.prefix && <span className="pfx">{f.prefix}</span>}
          {input}
          {f.suffix && <span className="sfx">{f.suffix}</span>}
        </div>
      );
    }
    return input;
  })();

  const message = error || f.hint;

  return (
    <div className={'field' + span + (error ? ' err' : '')}>
      <label htmlFor={id}>
        {f.label}
        {f.required && <span className="req">*</span>}
        {f.optional && <span className="opt">optional</span>}
      </label>
      {control}
      {message && <div className="msg">{message}</div>}
    </div>
  );
}

/**
 * Image picker for a small brand mark.
 *
 * The file never leaves the browser as-is. It is drawn onto a canvas at 256px on
 * its longest side and read back as a PNG data URL, which does three things at
 * once: a 4 MB photo becomes a few tens of kilobytes, anything scriptable in an
 * SVG is discarded in the redraw, and the value is a plain string the ordinary
 * form submit already knows how to send.
 */
const LOGO_MAX_PX = 256;

function readAsLogo(file) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) return reject(new Error('Choose an image file.'));
    if (file.size > 4 * 1024 * 1024) return reject(new Error('Pick an image under 4 MB.'));

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read that file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('That file is not a readable image.'));
      img.onload = () => {
        const scale = Math.min(1, LOGO_MAX_PX / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        try {
          resolve(canvas.toDataURL('image/png'));
        } catch {
          reject(new Error('That image could not be converted. Try a PNG or JPG.'));
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function LogoField({ id, value, onChange }) {
  const inputRef = useRef(null);
  const [problem, setProblem] = useState(null);
  const [busy, setBusy] = useState(false);

  async function pick(e) {
    const file = e.target.files?.[0];
    e.target.value = '';           // so picking the same file twice still fires
    if (!file) return;
    setBusy(true);
    setProblem(null);
    try {
      onChange(await readAsLogo(file));
    } catch (err) {
      setProblem(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="logo-field">
      <div className={'logo-prev' + (value ? '' : ' empty')}>
        {value ? <img src={value} alt="" /> : <span>No logo</span>}
      </div>

      <div className="logo-actions">
        <input
          ref={inputRef} id={id} type="file" hidden onChange={pick}
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
        />
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => inputRef.current?.click()}>
            {busy ? 'Reading…' : value ? 'Replace image' : 'Choose image'}
          </button>
          {value && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => { setProblem(null); onChange(''); }}>
              Remove
            </button>
          )}
        </div>
        <div className={'logo-note' + (problem ? ' bad' : '')}>
          {problem || 'PNG, JPG or WEBP. Scaled to 256px and stored with the business record.'}
        </div>
      </div>
    </div>
  );
}