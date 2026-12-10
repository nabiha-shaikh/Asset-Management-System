import { useState } from 'react';
import { api } from '../api.js';
import { useResource } from '../lib/useResource.js';
import { Form } from '../components/Form.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { Card, PageHead, Pill, useToast } from '../components/ui.jsx';
import { WriteGuard } from '../components/WriteGuard.jsx';
import { EditingBanner, RowActions } from '../components/RowActions.jsx';
import { useAuth, useReference, useScope } from '../components/Shell.jsx';
import { CUR, money, titleCase } from '../lib/format.js';

/** Shared layout: form on the left, guidance on the right, listing underneath. */
function MasterPage({ eyebrow, title, description, form, side, table, editing, onCancelEdit }) {
  return (
    <div>
      <PageHead eyebrow={eyebrow} title={title} description={description} />
      <div className="split">
        <div>
          {editing && <EditingBanner label={editing} onCancel={onCancelEdit} />}
          <WriteGuard>{form}</WriteGuard>
        </div>
        <div className="ctx">{side}</div>
      </div>
      <div style={{ marginTop: 18 }}>{table}</div>
    </div>
  );
}

/**
 * One form does both jobs. Selecting a row for editing swaps the form's initial
 * values and its submit handler, which is far less code than a second form and
 * guarantees the same validation applies to a correction as to a new record.
 */
function useEditable() {
  const [editing, setEditing] = useState(null);
  const [tick, setTick] = useState(0);
  const bump = () => setTick((n) => n + 1);
  const start = (row) => { setEditing(row); bump(); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const stop = () => { setEditing(null); bump(); };
  return { editing, start, stop, tick, formKey: `${editing?.id || 'new'}-${tick}` };
}

/* ========================================================================== */
/* MD-01  Asset types                                                          */
/* ========================================================================== */
export function AssetTypesPage() {
  const toast = useToast();
  const ref = useReference();
  const { business } = useScope();
  const { data, loading, error, reload } = useResource('/master/asset-types');
  const bizShort = business ? ref.businessById?.[business]?.short : '';
  const typeRows = (data || []).filter((t) => !bizShort || !t.code.includes('-') || t.code.endsWith(`-${bizShort}`));
  const { editing, start, stop, formKey } = useEditable();

  return (
    <MasterPage
      eyebrow="Master data · MD-01"
      title="Asset types"
      description="Categories group the register for reporting. Every prefix names the business it belongs to, for example LAP-XG for Xperts Global or LAP-HOO for Hoopoe Studio."
      editing={editing?.name}
      onCancelEdit={stop}
      form={
        <Form
          key={formKey}
          initial={editing ? { name: editing.name, code: editing.code } : {}}
          cardTitle={editing ? 'Edit asset type' : 'New asset type'}
          cardSub="The type prefix becomes the first block of every asset code in this category."
          submitLabel={editing ? 'Save changes' : 'Create asset type'}
          fields={[
            { name: 'name', label: 'Category name', type: 'text', required: true, span: 2, placeholder: 'Laptop & Notebook', hint: 'How this category appears in reports and dropdowns.' },
            {
              name: 'code', label: 'Code prefix', type: 'text', required: true, mono: true, placeholder: 'LAP-XG',
              hint: editing && editing.assetCount > 0
                ? `Locked. ${editing.assetCount} asset code(s) already start with ${editing.code}.`
                : `Type, a dash, then the business: ${(ref.businesses || []).map((b) => `LAP-${b.short}`).join(' or ') || 'LAP-XG'}.`,
              disabled: Boolean(editing && editing.assetCount > 0),
              validate: (v) => {
                const val = String(v || '').trim().toUpperCase();
                const shorts = (ref.businesses || []).map((b) => b.short);
                if (!/^[A-Z]{2,4}-[A-Z0-9]{2,8}$/.test(val)) {
                  return `Write the type and the business, e.g. ${shorts.map((s) => `LAP-${s}`).join(' or ') || 'LAP-XG'}.`;
                }
                const owner = val.slice(val.lastIndexOf('-') + 1);
                if (shorts.length && !shorts.includes(owner)) {
                  return `${owner} is not a business. End the prefix with ${shorts.map((s) => `-${s}`).join(' or ')}.`;
                }
                return null;
              },
            },
          ]}
          onSubmit={async (values) => {
            if (editing) {
              await api.patch(`/master/asset-types/${editing.id}`, values);
              toast('Asset type updated', `${values.name} saved.`);
            } else {
              const created = await api.post('/master/asset-types', values);
              toast(
                created.reactivated ? 'Asset type restored' : 'Asset type created',
                `${created.name} is now available when registering assets.`
              );
            }
            await Promise.all([reload(), ref.reload()]);
            stop();
          }}
        />
      }
      side={
        <Card title="How codes are built">
          <p style={{ margin: '0 0 10px' }}>
            An asset code is assembled from three parts, so it stays readable on a printed tag:
          </p>
          <div className="mono" style={{ background: 'var(--surface-3)', padding: '10px 12px', borderRadius: 7, fontSize: 12.5, color: 'var(--prussian)', fontWeight: 600 }}>
            LAP-XG-0004
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 12px', marginTop: 12, fontSize: 11.8 }}>
            <b className="mono">LAP</b><span>asset type</span>
            <b className="mono">XG</b><span>owning business (XG or HOO)</span>
            <b className="mono">0004</b><span>running number within that pair</span>
          </div>
          <p style={{ margin: '12px 0 0', color: 'var(--ink-3)', fontSize: 11.5 }}>
            The number comes from a sequence table reserved inside the same transaction that saves the asset,
            so two people saving at once can never receive the same code.
          </p>
        </Card>
      }
      table={
        <DataTable
          title="Asset types on file"
          sub="The last part of each prefix is the business the type belongs to."
          rows={typeRows} loading={loading} error={error} onRetry={reload}
          defaultSort="name"
          columns={[
            { key: 'code', label: 'Prefix', cls: 'code' },
            { key: 'name', label: 'Category' },
            { key: 'assetCount', label: 'Assets', cls: 'num', total: true },
            { key: 'grossCost', label: `Gross cost (${CUR})`, cls: 'money', total: true, render: (r) => money(r.grossCost) },
            {
              key: 'id', label: '', sortable: false, csv: () => '',
              render: (r) => (
                <RowActions
                  row={r} label="asset type" onEdit={start}
                  deletePath={(x) => `/master/asset-types/${x.id}`}
                  onDeleted={async () => { await Promise.all([reload(), ref.reload()]); stop(); }}
                />
              ),
            },
          ]}
          empty={{ title: 'No asset types yet', body: 'Create at least one category before registering assets.' }}
        />
      }
    />
  );
}

/* ========================================================================== */
/* MD-02  Approving authority                                                  */
/* ========================================================================== */
export function AuthoritiesPage() {
  const toast = useToast();
  const ref = useReference();
  const { data, loading, error, reload } = useResource('/master/authorities');
  const { editing, start, stop, formKey } = useEditable();

  const rows = (data || []).map((a) => ({ ...a, businessName: a.business.name, businessId: a.business.id }));

  return (
    <MasterPage
      eyebrow="Master data · MD-02"
      title="Approving authority"
      description="Only people listed here can be named as approver on a registration, repair, movement or disposal. Keeping the list short keeps the audit trail meaningful."
      editing={editing?.name}
      onCancelEdit={stop}
      form={
        <Form
          key={formKey}
          initial={editing ? { name: editing.name, title: editing.title, businessId: editing.businessId } : {}}
          cardTitle={editing ? 'Edit authority' : 'New approving authority'}
          cardSub="Authorities appear in the Approved by list on every transaction form."
          submitLabel={editing ? 'Save changes' : 'Create authority'}
          fields={[
            { name: 'businessId', label: 'Business', type: 'select', required: true, options: ref.opt?.businesses || [], placeholder: 'Select a business' },
            { name: 'name', label: 'Authority name', type: 'text', required: true, placeholder: 'Full name as it should appear on approvals' },
            { name: 'title', label: 'Designation', type: 'text', required: true, placeholder: 'Director of Operations' },
          ]}
          onSubmit={async (values) => {
            if (editing) {
              await api.patch(`/master/authorities/${editing.id}`, values);
              toast('Authority updated', `${values.name} saved.`);
            } else {
              const created = await api.post('/master/authorities', values);
              toast('Authority created', `${created.name} can now approve transactions.`);
            }
            await Promise.all([reload(), ref.reload()]);
            stop();
          }}
        />
      }
      side={
        <Card title="Why this matters">
          <p style={{ margin: '0 0 10px' }}>
            Every transaction stores the approver and the date. During an audit those two fields are usually
            the first thing checked.
          </p>
          <p style={{ margin: 0 }}>
            Retire an authority when someone leaves rather than reusing the record. Past transactions keep the
            original name, because the row is deactivated and never deleted.
          </p>
        </Card>
      }
      table={
        <DataTable
          title="Authorities on file"
          rows={rows} loading={loading} error={error} onRetry={reload}
          searchKeys={['name', 'title', 'businessName']}
          defaultSort="name"
          filters={[{ id: 'biz', label: 'All businesses', get: (r) => r.businessId, options: ref.opt?.businesses || [] }]}
          columns={[
            { key: 'name', label: 'Authority', render: (r) => <b style={{ fontWeight: 600 }}>{r.name}</b> },
            { key: 'title', label: 'Designation' },
            { key: 'businessName', label: 'Business' },
            { key: 'approvals', label: 'Approvals', cls: 'num', total: true },
            {
              key: 'id', label: '', sortable: false, csv: () => '',
              render: (r) => (
                <RowActions
                  row={r} label="authority" onEdit={start}
                  deletePath={(x) => `/master/authorities/${x.id}`}
                  onDeleted={async () => { await Promise.all([reload(), ref.reload()]); stop(); }}
                />
              ),
            },
          ]}
          empty={{ title: 'No authorities yet', body: 'Add an approver before recording any transaction.' }}
        />
      }
    />
  );
}

/* ========================================================================== */
/* MD-03  Vendors                                                              */
/* ========================================================================== */
export function VendorsPage() {
  const toast = useToast();
  const ref = useReference();
  const { data, loading, error, reload } = useResource('/master/vendors');
  const { editing, start, stop, formKey } = useEditable();

  return (
    <MasterPage
      eyebrow="Master data · MD-03"
      title="Vendors"
      description="The supplier behind each asset and each paid repair. Vendor spend rolls up automatically in the vendor list report."
      editing={editing?.name}
      onCancelEdit={stop}
      form={
        <Form
          key={formKey}
          initial={editing || {}}
          cardTitle={editing ? 'Edit vendor' : 'New vendor'}
          cardSub="Vendors are selected on registration and on repair or service entries."
          submitLabel={editing ? 'Save changes' : 'Create vendor'}
          fields={[
            { name: 'name', label: 'Vendor name', type: 'text', required: true, span: 2, placeholder: 'Registered business name' },
            {
              name: 'ntn', label: 'N.T.N.', type: 'text', mono: true, optional: true, placeholder: '0000000-0',
              validate: (v) => (v && !/^\d{6,8}-?\d?$/.test(v) ? 'Format looks off. Expected something like 3827461-5.' : null),
            },
            { name: 'contact', label: 'Contact detail', type: 'text', required: true, placeholder: '+92 21 0000 0000' },
            { name: 'description', label: 'What they supply', type: 'text', span: 2, optional: true, placeholder: 'IT hardware, corporate accounts' },
            { name: 'address', label: 'Address', type: 'textarea', span: 3, optional: true, placeholder: 'Street, area, city' },
          ]}
          onSubmit={async (values) => {
            if (editing) {
              await api.patch(`/master/vendors/${editing.id}`, values);
              toast('Vendor updated', `${values.name} saved.`);
            } else {
              const created = await api.post('/master/vendors', values);
              toast('Vendor created', `${created.name} can now be selected on asset and repair entries.`);
            }
            await Promise.all([reload(), ref.reload()]);
            stop();
          }}
        />
      }
      side={
        <Card title="Before you add one">
          <p style={{ margin: '0 0 10px' }}>
            Check the list below first. Duplicate vendor records split the spend history and make the vendor
            report misleading.
          </p>
          <p style={{ margin: 0 }}>
            N.T.N. is optional for overseas suppliers, but leaving it blank on a local vendor will slow down
            the finance team at filing time.
          </p>
        </Card>
      }
      table={
        <DataTable
          title="Vendors on file"
          rows={data || []} loading={loading} error={error} onRetry={reload}
          searchKeys={['name', 'description', 'contact', 'ntn']}
          defaultSort="totalSpend" defaultDir="desc"
          columns={[
            { key: 'name', label: 'Vendor', render: (r) => <b style={{ fontWeight: 600 }}>{r.name}</b> },
            { key: 'description', label: 'Supplies', cls: 'wrap' },
            { key: 'contact', label: 'Contact', cls: 'num' },
            { key: 'ntn', label: 'N.T.N.', cls: 'code', render: (r) => r.ntn || '—' },
            { key: 'assetCount', label: 'Assets', cls: 'num', total: true },
            { key: 'totalSpend', label: `Total spend (${CUR})`, cls: 'money', total: true, render: (r) => money(r.totalSpend) },
            {
              key: 'id', label: '', sortable: false, csv: () => '',
              render: (r) => (
                <RowActions
                  row={r} label="vendor" onEdit={start}
                  deletePath={(x) => `/master/vendors/${x.id}`}
                  onDeleted={async () => { await Promise.all([reload(), ref.reload()]); stop(); }}
                />
              ),
            },
          ]}
          empty={{ title: 'No vendors yet', body: 'Add a supplier before registering an asset.' }}
        />
      }
    />
  );
}

/* ========================================================================== */
/* MD-04  Stations and locations                                               */
/* ========================================================================== */
const SITE_TYPES = ['OFFICE', 'OPERATIONS', 'WAREHOUSE', 'STORE', 'SITE'].map((v) => ({
  value: v, label: titleCase(v),
}));

export function StationsPage() {
  const toast = useToast();
  const ref = useReference();
  const { business } = useScope();
  const { data, loading, error, reload } = useResource('/master/stations');
  const { editing, start, stop, formKey } = useEditable();

  const rows = (data || []).map((s) => ({ ...s, businessName: s.business.short, businessId: s.business.id }));

  return (
    <MasterPage
      eyebrow="Master data · MD-04"
      title="Stations & locations"
      description="Your original menu had a station report but no form behind it. This is that form. Every movement entry needs both a from and a to station drawn from this list."
      editing={editing?.name}
      onCancelEdit={stop}
      form={
        <Form
          key={formKey}
          cardTitle={editing ? 'Edit station' : 'New station or location'}
          cardSub="Stations are the physical sites an asset can sit at or move between."
          submitLabel={editing ? 'Save changes' : 'Create station'}
          initial={editing
            ? { name: editing.name, businessId: editing.businessId, type: editing.type, city: editing.city, address: editing.address || '' }
            : { businessId: business || '' }}
          fields={[
            { name: 'name', label: 'Station name', type: 'text', required: true, span: 2, placeholder: 'Karachi Head Office' },
            { name: 'businessId', label: 'Owning business', type: 'select', required: true, options: ref.opt?.businesses || [], placeholder: 'Select a business' },
            { name: 'type', label: 'Site type', type: 'select', required: true, options: SITE_TYPES, placeholder: 'Select a type' },
            { name: 'city', label: 'City', type: 'text', required: true, placeholder: 'Karachi' },
            { name: 'address', label: 'Address', type: 'text', optional: true, placeholder: 'Building, floor, area' },
          ]}
          onSubmit={async (values) => {
            if (editing) {
              await api.patch(`/master/stations/${editing.id}`, values);
              toast('Station updated', `${values.name} saved.`);
            } else {
              const created = await api.post('/master/stations', values);
              toast('Station created', `${created.name} is now available on movement and registration forms.`);
            }
            await Promise.all([reload(), ref.reload()]);
            stop();
          }}
        />
      }
      side={
        <Card title="Station versus office location">
          <p style={{ margin: '0 0 10px' }}>
            <b>Station</b> is the site, and it drives movement history and the location report.
          </p>
          <p style={{ margin: 0 }}>
            The <b>office location</b> field on the registration form is the free text spot within that site,
            such as a room or bay number. Keep it specific enough that someone doing a physical count can find
            the asset.
          </p>
        </Card>
      }
      table={
        <DataTable
          title="Stations on file"
          rows={rows} loading={loading} error={error} onRetry={reload}
          searchKeys={['name', 'city', 'address']}
          defaultSort="name"
          filters={[
            { id: 'biz', label: 'All businesses', get: (r) => r.businessId, options: ref.opt?.businesses || [] },
            { id: 'type', label: 'All site types', get: (r) => r.type, options: SITE_TYPES },
          ]}
          columns={[
            { key: 'name', label: 'Station', render: (r) => <b style={{ fontWeight: 600 }}>{r.name}</b> },
            { key: 'type', label: 'Type', render: (r) => <Pill tone="info">{titleCase(r.type)}</Pill>, csv: (r) => titleCase(r.type) },
            { key: 'businessName', label: 'Business' },
            { key: 'city', label: 'City' },
            { key: 'address', label: 'Address', cls: 'wrap' },
            { key: 'assetCount', label: 'Assets', cls: 'num', total: true },
            { key: 'nbv', label: `Net book value (${CUR})`, cls: 'money', total: true, render: (r) => money(r.nbv) },
            {
              key: 'id', label: '', sortable: false, csv: () => '',
              render: (r) => (
                <RowActions
                  row={r} label="station" onEdit={start}
                  deletePath={(x) => `/master/stations/${x.id}`}
                  disabled={r.assetCount > 0}
                  disabledHint="Assets are held here. Move them first."
                  onDeleted={async () => { await Promise.all([reload(), ref.reload()]); stop(); }}
                />
              ),
            },
          ]}
          empty={{ title: 'No stations yet', body: 'Add a site before recording asset movements.' }}
        />
      }
    />
  );
}

/* ========================================================================== */
/* MD-05  Employee directory                                                   */
/* ========================================================================== */
const DEPARTMENTS = ['Sales', 'Finance', 'IT', 'Human Resources', 'Operations', 'Logistics', 'Admin', 'Equipment']
  .map((d) => ({ value: d, label: d }));

export function EmployeesPage() {
  const toast = useToast();
  const ref = useReference();
  const { user } = useAuth();
  const { data, loading, error, reload } = useResource('/master/employees');
  const { editing, start, stop, formKey } = useEditable();

  const isAdmin = user?.role === 'ADMIN';
  const rows = data || [];

  return (
    <MasterPage
      eyebrow="Master data · MD-05"
      title="Employee directory"
      description="Everyone in the office, with their designation and work email. This is the list assets are assigned to. Signing in to the portal is handled separately, on the Portal users screen."
      editing={editing?.name}
      onCancelEdit={stop}
      form={
        <Form
          key={formKey}
          initial={editing
            ? { empCode: editing.empCode || '', name: editing.name, designation: editing.designation, dept: editing.dept, email: editing.email || '' }
            : {}}
          cardTitle={editing ? 'Edit employee' : 'New employee'}
          cardSub="Adding someone here makes them selectable as a custodian. It does not give them a login."
          submitLabel={editing ? 'Save changes' : 'Add employee'}
          fields={[
            {
              name: 'empCode', label: 'Employee code', type: 'text', optional: true, mono: true,
              placeholder: 'EMP-013',
              hint: 'Optional. If entered, use EMP- followed by 3 digits, for example EMP-013. Must be unique.',
              validate: (v) => {
                const code = String(v || '').trim();
                if (!code) return null;
                if (editing?.empCode && code === editing.empCode) return null;
                return /^EMP-\d{3}$/i.test(code) ? null : 'Use format EMP-013 (EMP- followed by 3 digits).';
              },
            },
            { name: 'name', label: 'Full name', type: 'text', required: true, span: 2, placeholder: 'Name as it should appear on asset records' },
            { name: 'designation', label: 'Designation', type: 'text', required: true, placeholder: 'Sales Executive' },
            { name: 'dept', label: 'Department', type: 'select', required: true, options: DEPARTMENTS, placeholder: 'Select a department' },
            {
              name: 'email', label: 'Work email', type: 'email', span: 2, optional: true,
              placeholder: 'name@company.com',
              hint: 'Contact detail for the directory. Not a sign-in.',
              validate: (v) => (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? 'That does not look like an email address.' : null),
            },
          ]}
          onSubmit={async (values) => {
            if (editing) {
              await api.patch(`/master/employees/${editing.id}`, values);
              toast('Employee updated', `${values.name} saved.`);
            } else {
              const created = await api.post('/master/employees', values);
              toast('Employee added', `${created.name} can now be named as custodian.`);
            }
            await Promise.all([reload(), ref.reload()]);
            stop();
          }}
        />
      }
      side={
        <Card title="Directory, not accounts">
          <p style={{ margin: '0 0 10px' }}>
            Most people belong here and nowhere else. They hold equipment, so they need to exist as a custodian,
            but they never open the system.
          </p>
          <p style={{ margin: '0 0 10px' }}>
            The few who do need to sign in get an account on <b>Portal users</b>, where you set their password
            and decide what they are allowed to do.
          </p>
          <p style={{ margin: 0, color: 'var(--ink-3)', fontSize: 11.5 }}>
            Anyone still holding a live asset cannot be deactivated. Move those items to another custodian
            first, otherwise the equipment ends up with nobody answerable for it.
          </p>
        </Card>
      }
      table={
        <DataTable
          title="Employees on file"
          sub="Custody value is the book value of the live assets each person currently holds."
          rows={rows} loading={loading} error={error} onRetry={reload}
          searchKeys={['empCode', 'name', 'designation', 'dept', 'email']}
          defaultSort="name"
          filters={[{ id: 'dept', label: 'All departments', get: (r) => r.dept, options: DEPARTMENTS }]}
          columns={[
            { key: 'empCode', label: 'Code', cls: 'code', render: (r) => r.empCode || '—' },
            { key: 'name', label: 'Employee', render: (r) => <b style={{ fontWeight: 600 }}>{r.name}</b> },
            { key: 'designation', label: 'Designation' },
            { key: 'dept', label: 'Department', render: (r) => <Pill tone="info">{r.dept}</Pill>, csv: (r) => r.dept },
            {
              key: 'email', label: 'Work email',
              render: (r) => (r.email
                ? <span className="mono" style={{ fontSize: 12 }}>{r.email}</span>
                : <span style={{ color: 'var(--ink-3)' }}>—</span>),
              csv: (r) => r.email || '',
            },
            {
              key: 'hasPortalAccess', label: 'Portal',
              render: (r) => (r.hasPortalAccess
                ? <Pill tone="ok">Has access</Pill>
                : <span style={{ color: 'var(--ink-3)' }}>No login</span>),
              sortValue: (r) => (r.hasPortalAccess ? 1 : 0),
              csv: (r) => (r.hasPortalAccess ? 'Yes' : 'No'),
            },
            { key: 'liveAssetCount', label: 'Assets held', cls: 'num', total: true },
            { key: 'custodyValue', label: `Custody value (${CUR})`, cls: 'money', total: true, render: (r) => money(r.custodyValue) },
            {
              key: 'id', label: '', sortable: false, csv: () => '',
              render: (r) => (
                <RowActions
                  row={r} label="employee" onEdit={start}
                  deletePath={isAdmin ? (x) => `/master/employees/${x.id}` : undefined}
                  disabled={r.assetCount > 0}
                  disabledHint="Still holding assets. Move them to another custodian first."
                  onDeleted={async () => { await Promise.all([reload(), ref.reload()]); stop(); }}
                />
              ),
            },
          ]}
          empty={{ title: 'No employees yet', body: 'Add someone before registering an asset, since every asset needs a custodian.' }}
        />
      }
    />
  );
}

/* ========================================================================== */
/* MD-06  Businesses                                                           */
/* ========================================================================== */
export function BusinessesPage() {
  const toast = useToast();
  const ref = useReference();
  const { data, loading, error, reload } = useResource('/master/businesses');
  const { editing, start, stop, formKey } = useEditable();
  const rows = data || [];

  const refreshAll = async () => { await Promise.all([reload(), ref.reload()]); };

  return (
    <MasterPage
      eyebrow="Master data · MD-06"
      title="Businesses"
      description="The companies in the group. Each one has its own asset codes, stations and approving authorities, and the scope switch in the top bar filters every report by whichever one you pick."
      editing={editing?.name}
      onCancelEdit={stop}
      form={
        <Form
          key={formKey}
          initial={editing ? { name: editing.name, code: editing.code, short: editing.short, logo: editing.logo || '' } : {}}
          cardTitle={editing ? 'Edit business' : 'New business'}
          cardSub="Adding one here makes it selectable on every form and in the scope switch."
          submitLabel={editing ? 'Save changes' : 'Create business'}
          fields={[
            { name: 'name', label: 'Registered name', type: 'text', required: true, span: 2, placeholder: 'XPERTS GLOBAL' },
            {
              name: 'code', label: 'Reference code', type: 'text', required: true, mono: true, placeholder: 'XG',
              hint: 'Internal reference. Not used in asset codes.',
              validate: (v) => (String(v).trim().length < 2 ? 'Enter at least two characters.' : null),
            },
            {
              name: 'short', label: 'Asset code prefix', type: 'text', required: true, mono: true, placeholder: 'XG',
              hint: editing && editing.assetCount > 0
                ? `Locked. ${editing.assetCount} asset code(s) already use ${editing.short}.`
                : 'Appears in the middle of every asset code, so keep it short.',
              disabled: Boolean(editing && editing.assetCount > 0),
              validate: (v) => (!/^[A-Za-z0-9]{2,8}$/.test(v) ? 'Use 2 to 8 letters or digits, no spaces.' : null),
            },
            {
              name: 'logo', label: 'Business logo', type: 'logo', span: 3, optional: true,
              hint: 'Appears in the sidebar whenever this company is selected in the scope switch.',
            },
          ]}
          onSubmit={async (values) => {
            if (editing) {
              await api.patch(`/master/businesses/${editing.id}`, {
                name: values.name, short: values.short, logo: values.logo ?? '',
              });
              toast('Business updated', `${values.name} saved.`);
            } else {
              const created = await api.post('/master/businesses', values);
              toast('Business created', `Assets for ${created.name} will be coded ***-${created.short}-0001.`);
            }
            await refreshAll();
            stop();
          }}
        />
      }
      side={
        <>
          <Card title="Why the prefix is locked">
            <p style={{ margin: '0 0 10px' }}>
              The prefix sits in the middle of every asset code this company has issued, for example{' '}
              <b className="mono">LAP-XG-0004</b>.
            </p>
            <p style={{ margin: 0 }}>
              Once even one asset exists, changing it would leave printed tags pointing at a company code that no
              longer exists. The system refuses, and tells you how many codes are affected. Fix a typo before the
              first asset, or create a new business instead.
            </p>
          </Card>
        </>
      }
      table={
        <DataTable
          title="Businesses on file"
          sub="Counts show how much of the register belongs to each company."
          rows={rows} loading={loading} error={error} onRetry={reload}
          searchKeys={['name', 'code', 'short']}
          defaultSort="assetCount" defaultDir="desc"
          columns={[
            {
              key: 'logo', label: '', sortable: false, cls: 'logo', csv: () => '',
              render: (r) => (r.logo
                ? <img className="row-logo" src={r.logo} alt="" />
                : <span className="row-logo empty">{(r.short || '?').slice(0, 2)}</span>),
            },
            { key: 'name', label: 'Business', render: (r) => <b style={{ fontWeight: 600 }}>{r.name}</b> },
            { key: 'code', label: 'Reference', cls: 'code' },
            { key: 'short', label: 'Code prefix', render: (r) => <Pill tone="info">{r.short}</Pill>, csv: (r) => r.short },
            { key: 'assetCount', label: 'Assets', cls: 'num', total: true },
            { key: 'authorityCount', label: 'Authorities', cls: 'num', total: true },
            {
              key: 'id', label: '', sortable: false, csv: () => '',
              render: (r) => (
                <RowActions
                  row={r} label="business" onEdit={start}
                  deletePath={(x) => `/master/businesses/${x.id}`}
                  onDeleted={async () => { await refreshAll(); stop(); }}
                />
              ),
            },
          ]}
          empty={{ title: 'No businesses yet', body: 'Add at least one company before registering an asset.' }}
        />
      }
    />
  );
}