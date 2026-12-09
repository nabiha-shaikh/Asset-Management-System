import { useRef, useState } from 'react';
import { api } from '../api.js';
import { useResource } from '../lib/useResource.js';
import { Form } from '../components/Form.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { Card, PageHead, Pill, useToast } from '../components/ui.jsx';
import { useAuth, useReference } from '../components/Shell.jsx';
import { fdate, titleCase } from '../lib/format.js';

const ROLES = [
    { value: 'VIEWER', label: 'Viewer · read and export only' },
    { value: 'CONTROLLER', label: 'Controller · can register and record transactions' },
    { value: 'ADMIN', label: 'Administrator · full access including this screen' },
];

const ROLE_TONE = { ADMIN: 'danger', CONTROLLER: 'info', VIEWER: 'mute' };

export default function UsersPage() {
    const toast = useToast();
    const ref = useReference();
    const { user: me } = useAuth();
    const { data, loading, error, reload } = useResource('/users');
    const { data: employees } = useResource('/master/employees');
    const [tick, setTick] = useState(0);
    const [manageTick, setManageTick] = useState(0);
    const [picked, setPicked] = useState('');
    const manageFormRef = useRef(null);

    const bizOptions = (ref.businesses || []).map((b) => ({ value: b.id, label: `${b.name} · ${b.short}` }));
    const sameSet = (a = [], b = []) =>
        a.length === b.length && [...a].sort().join() === [...b].sort().join();

    const rows = data || [];

    // Someone who already signs in should not be offered a second account.
    const linkable = (employees || []).filter(
        (e) => !e.hasPortalAccess && !rows.some((u) => u.employee?.id === e.id)
    );

    async function suspend(row) {
        if (!window.confirm(`Suspend ${row.name}? They will be signed out and cannot sign back in.`)) return;
        try {
            await api.del(`/users/${row.id}`);
            toast('Account suspended', `${row.name} can no longer sign in.`);
            await reload();
        } catch (err) {
            toast('Could not suspend', err.message, true);
        }
    }

    async function restore(row) {
        try {
            await api.post(`/users/${row.id}/restore`);
            toast('Account restored', `${row.name} can sign in again.`);
            await reload();
        } catch (err) {
            toast('Could not restore', err.message, true);
        }
    }

    async function permanentlyDelete(row) {
        const confirmed = window.confirm(
            `Permanently delete ${row.name} (${row.email})? This cannot be undone.`
        );
        if (!confirmed) return;

        try {
            await api.del(`/users/${row.id}/permanent`);
            toast('Account permanently deleted', `${row.email} can no longer sign in.`);
            await reload();
        } catch (err) {
            toast('Could not delete account', err.message, true);
        }
    }

    function selectAccountForPasswordReset(row) {
        setPicked(row.id);
        setManageTick((n) => n + 1);
        manageFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    return (
        <div>
            <PageHead
                eyebrow="Administration · AD-01"
                title="Portal users"
                description="Accounts that can sign in. Keep this list as short as the work allows, and give everyone the lowest level that still lets them do their job."
            />

            <div className="split">
                <Form
                    key={tick}
                    cardTitle="New account"
                    cardSub="Email addresses are unique. If an address already exists, update that account instead of creating a duplicate. Suspended accounts remain listed for history."
                    submitLabel="Create account"
                    initial={{ role: 'VIEWER', businessIds: [] }}
                    fields={[
                        { name: 'name', label: 'Account holder', type: 'text', required: true, span: 2, placeholder: 'Name shown in the sidebar and on approvals' },
                        {
                            name: 'role', label: 'Permission level', type: 'select', required: true,
                            options: ROLES, placeholder: 'Select a level',
                        },
                        {
                            name: 'email', label: 'Sign-in email', type: 'email', required: true, span: 2,
                            placeholder: 'name@company.com',
                            validate: (v) => (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? 'That does not look like an email address.' : null),
                        },
                        {
                            name: 'password', label: 'Temporary password', type: 'password', required: true,
                            placeholder: 'At least 8 characters',
                            hint: 'Share it once, then ask them to confirm they signed in.',
                            validate: (v) => (String(v).length < 8 ? 'Use at least 8 characters.' : null),
                        },
                        {
                            name: 'employeeId', label: 'Link to employee', type: 'select', span: 3, optional: true,
                            placeholder: 'Not linked to anyone in the directory',
                            hint: 'Optional. Useful when the account belongs to a member of staff who also holds assets.',
                            options: linkable.map((e) => ({ value: e.id, label: `${e.name} · ${e.designation}` })),
                        },
                        {
                            name: 'businessIds', label: 'Businesses this account may see', type: 'multi', span: 3,
                            optional: true,
                            hint: 'Leave every box unticked to give access to all companies. Ticking one or more narrows every screen, report and export to those companies only.',
                            options: bizOptions,
                        },
                    ]}
                    onSubmit={async (values) => {
                        const created = await api.post('/users', values);
                        toast('Account created', `${created.name} can sign in with ${created.email}.`);
                        await Promise.all([reload(), ref.reload()]);
                        setTick((n) => n + 1);
                    }}
                />

                <div className="ctx" ref={manageFormRef}>
                    <Form
                        key={`manage-${manageTick}`}
                        initial={{
                            id: picked,
                            businessIds: rows.find((u) => u.id === picked)?.businessIds || [],
                        }}
                        cardTitle="Reset a password"
                        cardSub="Use this when someone is locked out or to change access. You can also select a suspended account, save its changes here, then restore it from the Accounts list."
                        submitLabel="Save changes"
                        footNote="Leave a field blank to keep it as it is."
                        fields={[
                            {
                                name: 'id', label: 'Account', type: 'select', span: 3, required: true, placeholder: 'Select an account',
                                options: rows.map((u) => ({
                                    value: u.id,
                                    label: `${u.name} · ${u.email}${u.active ? '' : ' · Suspended'}`,
                                })),
                            },
                            {
                                name: 'password', label: 'New password', type: 'password', span: 3, optional: true,
                                placeholder: 'Leave blank to keep the current one',
                                validate: (v) => (v && String(v).length < 8 ? 'Use at least 8 characters.' : null),
                            },
                            {
                                name: 'role', label: 'New permission level', type: 'select', span: 3, optional: true,
                                options: ROLES, placeholder: 'Leave blank to keep the current level',
                            },
                            {
                                name: 'businessIds', label: 'Businesses', type: 'multi', span: 3, optional: true,
                                hint: 'Untick everything to put the account back on all companies.',
                                options: bizOptions,
                            },
                        ]}
                        onChange={(vals, { setValue }) => {
                            // Picking an account pulls its current companies into the
                            // checkboxes, so the form shows what is, not a blank slate.
                            if (vals.id && vals.id !== picked) {
                                setPicked(vals.id);
                                setValue('businessIds', rows.find((u) => u.id === vals.id)?.businessIds || []);
                            }
                        }}
                        onSubmit={async ({ id, password, role, businessIds }) => {
                            const current = rows.find((u) => u.id === id)?.businessIds || [];
                            const next = businessIds || [];
                            const bizChanged = !sameSet(current, next);

                            if (!password && !role && !bizChanged) {
                                toast('Nothing to change', 'Set a new password, pick a different level, or change the businesses.', true);
                                return;
                            }
                            await api.patch(`/users/${id}`, {
                                ...(password ? { password } : {}),
                                ...(role ? { role } : {}),
                                ...(bizChanged ? { businessIds: next } : {}),
                            });
                            const wasSuspended = !rows.find((u) => u.id === id)?.active;
                            toast(
                                'Account updated',
                                wasSuspended
                                    ? 'Changes saved. Restore this account from the Accounts list to allow sign-in.'
                                    : bizChanged ? 'Business access saved.' : password ? 'The old password no longer works.' : 'Permission level saved.'
                            );
                            setPicked('');
                            await reload();
                            setManageTick((n) => n + 1);
                        }}
                    />

                    <Card title="What each level can do">
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 12.3, color: 'var(--ink-2)', lineHeight: 1.55 }}>
                            <div>
                                <Pill tone="mute">Viewer</Pill>
                                <div style={{ marginTop: 6 }}>
                                    Opens every report and exports CSV, but cannot register, move or dispose of anything. Right for
                                    most people who just need to look something up.
                                </div>
                            </div>
                            <div>
                                <Pill tone="info">Controller</Pill>
                                <div style={{ marginTop: 6 }}>
                                    Everything a viewer can do, plus registering assets and recording repairs, movements and
                                    disposals. For whoever actually keeps the register current.
                                </div>
                            </div>
                            <div>
                                <Pill tone="danger">Administrator</Pill>
                                <div style={{ marginTop: 6 }}>
                                    Full access, including this screen. An administrator can hand out access to anyone, so keep the
                                    count low. The system will not let you remove the last one.
                                </div>
                            </div>
                        </div>
                    </Card>
                </div>
            </div>

            <div style={{ marginTop: 18 }}>
                <DataTable
                    title="Accounts"
                    sub="Suspend accounts to retain them for history, or permanently delete an account when it is no longer needed."
                    rows={rows} loading={loading} error={error} onRetry={reload}
                    searchKeys={['name', 'email', 'linkedTo']}
                    defaultSort="name"
                    filters={[
                        { id: 'role', label: 'All levels', get: (r) => r.role, options: ROLES.map((r) => ({ value: r.value, label: r.label.split(' · ')[0] })) },
                        {
                            id: 'status', label: 'Any status', get: (r) => (r.active ? 'ACTIVE' : 'SUSPENDED'),
                            options: [{ value: 'ACTIVE', label: 'Active' }, { value: 'SUSPENDED', label: 'Suspended' }],
                        },
                    ]}
                    columns={[
                        {
                            key: 'name', label: 'Account',
                            render: (r) => (
                                <span>
                                    <b style={{ fontWeight: 600 }}>{r.name}</b>
                                    {r.id === me?.id && <span style={{ color: 'var(--ink-3)', fontSize: 11 }}> · you</span>}
                                </span>
                            ),
                        },
                        { key: 'email', label: 'Signs in as', cls: 'code' },
                        {
                            key: 'businessLabel', label: 'Businesses',
                            render: (r) => (r.businessIds?.length
                                ? <span className="mono" style={{ fontSize: 11.5 }}>{r.businessLabel}</span>
                                : <Pill tone="info">All businesses</Pill>),
                            csv: (r) => r.businessLabel,
                        },
                        { key: 'role', label: 'Level', render: (r) => <Pill tone={ROLE_TONE[r.role]}>{titleCase(r.role)}</Pill>, csv: (r) => titleCase(r.role) },
                        {
                            key: 'linkedTo', label: 'Directory entry',
                            render: (r) => r.linkedTo || <span style={{ color: 'var(--ink-3)' }}>Not linked</span>,
                            csv: (r) => r.linkedTo || '',
                        },
                        {
                            key: 'active', label: 'Status',
                            render: (r) => (r.active ? <Pill tone="ok">Active</Pill> : <Pill tone="mute">Suspended</Pill>),
                            sortValue: (r) => (r.active ? 1 : 0),
                            csv: (r) => (r.active ? 'Active' : 'Suspended'),
                        },
                        {
                            key: 'passwordReset', label: 'Password', sortable: false, csv: () => '',
                            render: (r) => (
                                <button
                                    className="btn btn-sm"
                                    type="button"
                                    onClick={() => selectAccountForPasswordReset(r)}
                                >
                                    Reset password
                                </button>
                            ),
                        },
                        { key: 'createdAt', label: 'Created', render: (r) => fdate(r.createdAt), sortValue: (r) => r.createdAt },
                        {
                            key: 'id', label: '', sortable: false, csv: () => '',
                            render: (r) => (r.id === me?.id ? (
                                <span style={{ color: 'var(--ink-3)', fontSize: 11.5 }}>Your account</span>
                            ) : (
                                <div style={{ display: 'flex', gap: 6 }}>
                                    {r.active ? (
                                        <button className="btn btn-sm" onClick={() => suspend(r)}>Suspend</button>
                                    ) : (
                                        <button className="btn btn-sm" onClick={() => restore(r)}>Restore</button>
                                    )}
                                    <button className="btn btn-sm btn-danger" onClick={() => permanentlyDelete(r)}>
                                        Delete
                                    </button>
                                </div>
                            )),
                        },
                    ]}
                    empty={{ title: 'No accounts yet', body: 'Create one above so somebody can sign in.' }}
                />
            </div>
        </div>
    );
}