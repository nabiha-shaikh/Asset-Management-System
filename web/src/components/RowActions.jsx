import { useState } from 'react';
import { Icon, useToast } from './ui.jsx';
import { api } from '../api.js';

/**
 * Edit and Delete buttons for a table row.
 *
 * Delete goes through a typed confirmation rather than a plain window.confirm,
 * because the API may answer either "deleted" or "kept on file and deactivated"
 * and the person needs to see which one actually happened.
 */
/** Reads back what a forced delete actually took with it. */
const summarise = (removed) => {
    const bits = [];
    const add = (n, one, many) => { if (n) bits.push(`${n} ${n === 1 ? one : many}`); };
    add(removed?.assets, 'asset', 'assets');
    add(removed?.movements, 'movement', 'movements');
    add(removed?.activities, 'activity record', 'activity records');
    add(removed?.disposals, 'disposal', 'disposals');
    add(removed?.stations, 'station', 'stations');
    add(removed?.authorities, 'authority', 'authorities');
    return bits.length ? `Also removed ${bits.join(', ')}.` : 'Nothing else referenced it.';
};

export function RowActions({ row, onEdit, onDeleted, deletePath, label, disabled, disabledHint, extra }) {
    const toast = useToast();
    const [busy, setBusy] = useState(false);
    const [confirming, setConfirming] = useState(false);
    const [kept, setKept] = useState(null);
    const [typed, setTyped] = useState('');

    async function remove(force) {
        setBusy(true);
        try {
            const result = await api.del(deletePath(row) + (force ? '?force=1' : ''));

            // The row survived because something still points at it. Rather than
            // calling that a failure, offer the hard delete — but only after the
            // person has read what it would take with it.
            if (!force && result?.action === 'DEACTIVATED') {
                setKept({ name: result.label, reason: result.reason });
                setConfirming(false);
                await onDeleted?.();
                return;
            }

            toast(
                `${result?.label || label} deleted`,
                force ? summarise(result?.removed) : 'Removed completely, since nothing referenced it.'
            );
            setKept(null);
            setTyped('');
            setConfirming(false);
            await onDeleted?.();
        } catch (err) {
            // A refusal — "still holding assets", "has transactions against it" — is
            // the API erring on the safe side, not a dead end. Show the reason and
            // offer the hard delete rather than only reporting failure.
            if (!force && err.status === 400) {
                setKept({ name: row.name || row.code || label, reason: err.message });
            } else {
                toast('Could not delete', err.message, true);
            }
            setConfirming(false);
        } finally {
            setBusy(false);
        }
    }

    if (kept) {
        const ready = typed.trim() === kept.name;
        return (
            <div className="force-box">
                <div className="force-kept">
                    <b>{kept.name}</b> was kept on file. {kept.reason}
                </div>
                <div className="force-warn">
                    Deleting it permanently also removes every asset, movement, repair and
                    disposal that depends on it. There is no undo.
                </div>
                <div className="force-row">
                    <input
                        className="tsearch"
                        autoFocus
                        placeholder={`Type ${kept.name} to confirm`}
                        value={typed}
                        onChange={(e) => setTyped(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter' && ready) remove(true); }}
                    />
                    <button className="btn btn-sm btn-danger" disabled={!ready || busy} onClick={() => remove(true)}>
                        {busy ? '…' : 'Delete permanently'}
                    </button>
                    <button
                        className="btn btn-sm btn-ghost" disabled={busy}
                        onClick={() => { setKept(null); setTyped(''); }}
                    >
                        Keep it
                    </button>
                </div>
            </div>
        );
    }

    if (confirming) {
        return (
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <span style={{ fontSize: 11.5, color: 'var(--ink-2)' }}>Sure?</span>
                <button className="btn btn-sm btn-danger" onClick={() => remove(false)} disabled={busy}>
                    {busy ? '…' : 'Yes, remove'}
                </button>
                <button className="btn btn-sm btn-ghost" onClick={() => setConfirming(false)} disabled={busy}>
                    No
                </button>
            </div>
        );
    }

    return (
        <div style={{ display: 'flex', gap: 6 }}>
            {extra}
            {onEdit && (
                <button className="btn btn-sm" onClick={() => onEdit(row)} title={`Edit ${label}`}>
                    Edit
                </button>
            )}
            {deletePath && (
                <button
                    className="btn btn-sm btn-danger"
                    onClick={() => setConfirming(true)}
                    disabled={disabled}
                    title={disabled ? disabledHint : `Delete ${label}`}
                >
                    Delete
                </button>
            )}
        </div>
    );
}

/**
 * Small banner shown above a form when it is editing an existing record rather
 * than creating a new one, so nobody saves over the wrong row by accident.
 */
export function EditingBanner({ label, onCancel }) {
    return (
        <div
            className="hint-box"
            style={{ marginBottom: 14, background: 'var(--info-tint)', borderColor: 'var(--info)' }}
        >
            <span className="hi" style={{ color: 'var(--info)' }}><Icon.info /></span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%' }}>
                <span>
                    Editing <b>{label}</b>. Saving updates this record rather than creating a new one.
                </span>
                <button className="btn btn-sm" style={{ marginLeft: 'auto' }} onClick={onCancel}>
                    Cancel
                </button>
            </div>
        </div>
    );
}

/**
 * Void prompt for transactions. A reason is compulsory: the entry stays in every
 * report, so anyone reading it later needs to know why it was cancelled.
 */
export function VoidButton({ row, path, onDone, disabled, disabledHint }) {
    const toast = useToast();
    const [open, setOpen] = useState(false);
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);

    async function submit() {
        if (reason.trim().length < 5) {
            toast('Reason too short', 'Say why this entry is being voided.', true);
            return;
        }
        setBusy(true);
        try {
            await api.post(path(row), { reason: reason.trim() });
            toast('Entry voided', 'It stays on the record, struck through, and the asset has been put back.');
            setOpen(false);
            setReason('');
            await onDone?.();
        } catch (err) {
            toast('Could not void', err.message, true);
        } finally {
            setBusy(false);
        }
    }

    if (row.voidedAt) return <span style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>Voided</span>;

    if (open) {
        return (
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input
                    className="tsearch"
                    style={{ width: 200 }}
                    autoFocus
                    placeholder="Why is this being voided?"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && submit()}
                />
                <button className="btn btn-sm btn-danger" onClick={submit} disabled={busy}>
                    {busy ? '…' : 'Void'}
                </button>
                <button className="btn btn-sm btn-ghost" onClick={() => setOpen(false)} disabled={busy}>
                    Cancel
                </button>
            </div>
        );
    }

    return (
        <button
            className="btn btn-sm btn-danger"
            onClick={() => setOpen(true)}
            disabled={disabled}
            title={disabled ? disabledHint : 'Void this entry'}
        >
            Void
        </button>
    );
}