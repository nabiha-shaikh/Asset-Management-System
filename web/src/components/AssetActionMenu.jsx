import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../api.js';
import { Form } from './Form.jsx';
import { useReference } from './Shell.jsx';
import { Icon, useToast } from './ui.jsx';
import { AssetCredentialsForm } from './AssetCredentialsForm.jsx';
import { CUR, today } from '../lib/format.js';

/**
 * The dot menu that sits at the end of every asset row.
 *
 * Edit and Delete behave exactly as the old buttons did. The five transaction
 * actions open a compact sheet on the same page rather than sending the person
 * to another screen — the asset is already chosen, so the only thing left to
 * collect is the handful of fields that entry needs. Every sheet posts to the
 * same endpoint as the full transaction page, so validation, status changes and
 * the audit trail are identical either way.
 */

const ACT_LABEL = { REPAIR: 'Repair', SELL: 'Sale', SCRAP: 'Scrap' };
const OFF_REGISTER = 'This asset has left the live register.';
const minLen = (v) => (String(v || '').trim().length < 5 ? 'Add a little more detail.' : null);
const notFuture = (v) => (v > today() ? 'This date cannot be in the future.' : null);

export function AssetActionMenu({ row, onEdit, onChanged, canWrite = false, isAdmin = false }) {
    const [open, setOpen] = useState(false);
    const [pos, setPos] = useState(null);
    const [sheet, setSheet] = useState(null);
    const btnRef = useRef(null);

    const live = row.active !== false;
    const disposed = row.status === 'DISPOSED';

    const items = [];
    if (isAdmin) items.push({ key: 'credentials', label: 'Manage credentials' });
    if (canWrite && onEdit) items.push({ key: 'edit', label: 'Edit', off: !live, hint: OFF_REGISTER });
    if (isAdmin) items.push({ key: 'delete', label: 'Delete', danger: true, off: !live, hint: OFF_REGISTER });
    if (canWrite) {
        if (items.length) items.push({ key: 'sep' });
        items.push({ key: 'REPAIR', label: 'Repair', off: !live, hint: OFF_REGISTER });
        items.push({ key: 'SELL', label: 'Sell', off: !live, hint: OFF_REGISTER });
        items.push({ key: 'SCRAP', label: 'Scrap', danger: true, off: !live, hint: OFF_REGISTER });
        items.push({ key: 'move', label: 'Move', off: !live, hint: OFF_REGISTER });
        items.push({ key: 'dispose', label: 'Dispose off', danger: true, off: disposed, hint: 'Already disposed.' });
    }

    const count = items.length;

    // Fixed positioning, rendered into the body, because the table scrolls
    // horizontally and would otherwise clip the menu.
    useEffect(() => {
        if (!open) return undefined;

        const place = () => {
            const el = btnRef.current;
            if (!el) return;
            const r = el.getBoundingClientRect();
            const W = 194;
            const H = 40 + count * 32;
            const left = Math.max(8, Math.min(r.right - W, window.innerWidth - W - 8));
            const below = r.bottom + 6;
            const top = below + H > window.innerHeight - 8 ? Math.max(8, r.top - H - 6) : below;
            setPos({ left, top });
        };

        const close = () => setOpen(false);
        const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };

        place();
        window.addEventListener('resize', place);
        window.addEventListener('scroll', close, true);
        document.addEventListener('keydown', onKey);
        return () => {
            window.removeEventListener('resize', place);
            window.removeEventListener('scroll', close, true);
            document.removeEventListener('keydown', onKey);
        };
    }, [open, count]);

    if (!count) return null;

    const choose = (key) => {
        setOpen(false);
        if (key === 'edit') { onEdit?.(row); return; }
        setSheet(key);
    };

    return (
        <>
            <button
                ref={btnRef}
                type="button"
                className={'dot-btn' + (open ? ' on' : '')}
                aria-haspopup="menu"
                aria-expanded={open}
                aria-label={`Actions for ${row.code}`}
                title="Actions"
                onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}
            >
                <span /><span /><span />
            </button>

            {open && pos && createPortal(
                <>
                    <div className="row-menu-catch" onMouseDown={() => setOpen(false)} />
                    <div className="row-menu" role="menu" style={{ left: pos.left, top: pos.top }}>
                        <div className="row-menu-head">{row.code}</div>
                        {items.map((it, i) => (it.key === 'sep' ? (
                            <div className="row-menu-sep" key={`sep-${i}`} />
                        ) : (
                            <button
                                key={it.key}
                                type="button"
                                role="menuitem"
                                className={it.danger ? 'danger' : undefined}
                                disabled={it.off}
                                title={it.off ? it.hint : undefined}
                                onClick={() => choose(it.key)}
                            >
                                {it.label}
                            </button>
                        )))}
                    </div>
                </>,
                document.body
            )}

            {sheet && createPortal(
                <ActionSheet
                    row={row}
                    action={sheet}
                    onClose={() => setSheet(null)}
                    onChanged={onChanged}
                />,
                document.body
            )}
        </>
    );
}

/* ========================================================================== */
/* The sheet                                                                   */
/* ========================================================================== */
function ActionSheet({ row, action, onClose, onChanged }) {
    const ref = useReference();
    const toast = useToast();
    const [busy, setBusy] = useState(false);
    const [blocked, setBlocked] = useState(null);
    const [typed, setTyped] = useState('');

    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('keydown', onKey);
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = '';
        };
    }, [onClose]);

    const shell = (title, sub, children) => (
        <div className="modal-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
            <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
                <div className="modal-head">
                    <div>
                        <div className="eyebrow">{row.code}</div>
                        <h3>{title}</h3>
                        {sub && <div className="sub" style={{ fontSize: 11.5, color: 'var(--ink-3)', marginTop: 2 }}>{sub}</div>}
                    </div>
                    <button className="icon-btn" type="button" onClick={onClose} aria-label="Close"><Icon.x /></button>
                </div>
                <div className="modal-body">{children}</div>
            </div>
        </div>
    );

    if (action === 'credentials') {
        return shell(
            'Manage credentials',
            'Access is limited to administrators. Values are encrypted in the database.',
            <AssetCredentialsForm row={row} onSaved={onChanged} />
        );
    }

    /* ----------------------------------------------------------- delete ----- */
    if (action === 'delete') {
        const doDelete = async (force) => {
            setBusy(true);
            try {
                const result = await api.del(`/assets/${row.code}${force ? '?force=1' : ''}`);
                const r = result?.removed;
                const wiped = (r?.activities || 0) + (r?.movements || 0) + (r?.disposals || 0);
                toast(
                    `${result?.label || row.code} deleted`,
                    force
                        ? `Its ${wiped} history ${wiped === 1 ? 'entry' : 'entries'} went with it.`
                        : 'Removed completely, since nothing referenced it.'
                );
                onClose();
                await onChanged?.();
            } catch (err) {
                // A refusal here means the asset carries history. That is a decision
                // for the administrator to make, not a dead end, so offer the harder
                // path rather than simply reporting failure.
                if (!force) setBlocked(err.message);
                else toast('Could not delete', err.message, true);
                setBusy(false);
            }
        };

        if (blocked) {
            const ready = typed.trim() === row.code;
            return shell('Delete permanently?', blocked, (
                <>
                    <div className="card-body" style={{ fontSize: 12.6, color: 'var(--ink-2)', lineHeight: 1.6 }}>
                        Deleting <b>{row.code}</b> now also erases every repair, movement and disposal
                        recorded against it. Reports covering those periods will change, and there is
                        no undo.
                        <div style={{ marginTop: 14 }}>
                            <input
                                className="ctrl mono"
                                autoFocus
                                placeholder={`Type ${row.code} to confirm`}
                                value={typed}
                                onChange={(e) => setTyped(e.target.value)}
                            />
                        </div>
                    </div>
                    <div className="card-foot">
                        <span style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>Consider disposing of it instead.</span>
                        <div className="right">
                            <button className="btn" type="button" onClick={onClose} disabled={busy}>Cancel</button>
                            <button
                                className="btn btn-danger" type="button"
                                onClick={() => doDelete(true)} disabled={!ready || busy}
                            >
                                {busy ? '…' : 'Delete permanently'}
                            </button>
                        </div>
                    </div>
                </>
            ));
        }

        return shell('Delete this asset?', 'This cannot be undone.', (
            <>
                <div className="card-body" style={{ fontSize: 12.6, color: 'var(--ink-2)', lineHeight: 1.6 }}>
                    An asset can only be deleted while it carries no repair, movement or disposal against it.
                    Anything with history stays on file — dispose of it instead, which takes it off the live
                    register but keeps the record readable.
                </div>
                <div className="card-foot">
                    <span style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>The code is never reissued.</span>
                    <div className="right">
                        <button className="btn" type="button" onClick={onClose} disabled={busy}>Cancel</button>
                        <button className="btn btn-danger" type="button" onClick={() => doDelete(false)} disabled={busy}>
                            {busy ? '…' : 'Yes, delete'}
                        </button>
                    </div>
                </div>
            </>
        ));
    }

    /* ------------------------------------------------- repair / sell / scrap - */
    if (['REPAIR', 'SELL', 'SCRAP'].includes(action)) {
        const fields = [
            { name: 'date', label: `${ACT_LABEL[action]} date`, type: 'date', required: true, noFuture: true, validate: notFuture },
            { name: 'approvedById', label: 'Approved by', type: 'select', required: true, options: ref.opt?.authorities || [], placeholder: 'Authorising officer' },
            {
                name: 'cost',
                label: action === 'SELL' ? 'Sale proceeds' : action === 'SCRAP' ? 'Salvage recovered' : 'Repair cost',
                type: 'money', prefix: CUR, optional: true, placeholder: '0',
                hint: action === 'SCRAP' ? 'Leave at zero if nothing was recovered.' : undefined,
            },
            { name: 'vendorId', label: 'Vendor', type: 'select', optional: true, options: ref.opt?.vendors || [], placeholder: action === 'REPAIR' ? 'Who did the work' : 'Counterparty' },
            { name: 'procureById', label: 'Arranged by', type: 'select', optional: true, options: ref.opt?.employees || [], placeholder: 'Who handled it internally' },
            { name: 'voucherRef', label: 'Voucher reference', type: 'text', mono: true, optional: true, placeholder: 'SV-2026-0000' },
            { name: 'jvRef', label: 'Reference JV', type: 'text', mono: true, optional: true, placeholder: 'JV-2026-0000' },
            {
                name: 'description', label: 'What happened', type: 'textarea', span: 3, required: true,
                placeholder: 'Describe the fault, the work carried out, or the terms of the sale',
                hint: 'This is the line an auditor reads first. Be specific.',
                validate: minLen,
            },
        ];

        return shell(
            action === 'REPAIR' ? 'Log a repair' : action === 'SELL' ? 'Record a sale' : 'Scrap this asset',
            action === 'REPAIR'
                ? 'The asset stays in service. Repair cost is expensed, so book value is untouched.'
                : 'This takes the asset off the live register straight away.',
            <Form
                fields={fields}
                initial={{ date: today() }}
                submitLabel={`Record ${ACT_LABEL[action].toLowerCase()}`}
                footNote="Fields marked * are required."
                resetOnSuccess={false}
                onSubmit={async (v) => {
                    const created = await api.post('/transactions/activities', { ...v, assetCode: row.code, type: action });
                    toast(
                        `${ACT_LABEL[action]} recorded`,
                        action === 'REPAIR'
                            ? `Logged against ${row.code}. The asset stays in service.`
                            : `${row.code} has been taken out of service. Record the disposal next.`
                    );
                    onClose();
                    await onChanged?.();
                    return created;
                }}
            />
        );
    }

    /* ----------------------------------------------------------- movement --- */
    if (action === 'move') {
        const fields = [
            { name: 'date', label: 'Movement date', type: 'date', required: true, noFuture: true, validate: notFuture },
            { name: 'approvedById', label: 'Approved by', type: 'select', required: true, options: ref.opt?.authorities || [], placeholder: 'Authorising officer' },
            { name: 'toStationId', label: 'Moving to', type: 'select', optional: true, options: ref.opt?.stations || [], placeholder: 'Leave blank to keep the same station' },
            { name: 'toCompanyId', label: 'Transfer to company', type: 'select', optional: true, options: ref.opt?.businesses || [], placeholder: 'Leave blank to keep the same company' },
            { name: 'toEmployeeId', label: 'New custodian', type: 'select', optional: true, options: ref.opt?.employees || [], placeholder: 'Select a new custodian', hint: 'Leave blank to keep the current custodian.' },
            { name: 'cost', label: 'Movement cost', type: 'money', prefix: CUR, optional: true, placeholder: '0', hint: 'Freight, labour, reinstallation.' },
            { name: 'jvRef', label: 'Reference JV', type: 'text', mono: true, optional: true, placeholder: 'JV-2026-0000', hint: 'Required when the owning company changes.' },
            {
                name: 'description', label: 'Reason for the move', type: 'textarea', span: 3, required: true,
                placeholder: 'Why the asset is being relocated and who requested it',
                validate: minLen,
            },
        ];

        return shell(
            'Move this asset',
            'Choose a new custodian or location. Leave company and station blank to keep them unchanged.',
            <Form
                fields={fields}
                initial={{ date: today() }}
                submitLabel="Record movement"
                resetOnSuccess={false}
                onSubmit={async (v) => {
                    const created = await api.post('/transactions/movements', { ...v, assetCode: row.code });
                    toast(
                        'Movement recorded',
                        created.toEmployee
                            ? `${row.code} is now assigned to ${created.toEmployee.name}. Its code and QR stay unchanged.`
                            : `${row.code} is now held at ${created.toStation.name}.`
                    );
                    onClose();
                    await onChanged?.();
                    return created;
                }}
            />
        );
    }

    /* ----------------------------------------------------------- disposal --- */
    const fields = [
        { name: 'date', label: 'Disposal date', type: 'date', required: true, noFuture: true, validate: notFuture },
        { name: 'approvedById', label: 'Approved by', type: 'select', required: true, options: ref.opt?.authorities || [], placeholder: 'Authorising officer' },
        { name: 'cost', label: 'Disposal cost or recovery', type: 'money', prefix: CUR, optional: true, placeholder: '0', hint: 'Collection charges, or proceeds if not already logged as a sale.' },
        {
            name: 'description', label: 'Disposal note', type: 'textarea', span: 3, required: true,
            placeholder: 'How the asset left the business, who collected it, and what was recovered',
            hint: 'Include the buyer or contractor name where money changed hands.',
            validate: minLen,
        },
    ];

    return shell(
        'Dispose of this asset',
        'Book value is frozen at the disposal date, so an old report still shows the amount written out.',
        <Form
            fields={fields}
            initial={{ date: today() }}
            submitLabel="Dispose of asset"
            resetOnSuccess={false}
            onSubmit={async (v) => {
                const created = await api.post('/transactions/disposals', { ...v, assetCode: row.code });
                toast('Asset disposed', `${row.code} has left the live register. The record stays available for audit.`);
                onClose();
                await onChanged?.();
                return created;
            }}
        />
    );
}