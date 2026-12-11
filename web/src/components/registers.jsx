import { DataTable } from './DataTable.jsx';
import { Pill, StatusPill } from './ui.jsx';
import { useScope, useReference } from './Shell.jsx';
import { useAuth } from './Shell.jsx';
import { VoidButton } from './RowActions.jsx';
import { AssetActionMenu } from './AssetActionMenu.jsx';
import { useResource } from '../lib/useResource.js';

import { ACTIVITY_TONE, CUR, fdate, money, STATUS, titleCase } from '../lib/format.js';


/** A voided entry stays visible but is struck through, so a correction reads as
 *  a correction rather than a gap in the register. */
const struck = (row, node) =>
  row.voidedAt
    ? <span style={{ textDecoration: 'line-through', opacity: 0.55 }} title={row.voidReason || 'Voided'}>{node}</span>
    : node;

/* ========================================================================== */
/* Repair / sell / scrap                                                       */
/* ========================================================================== */
export function ActivityRegister({ title, sub, refreshKey }) {
  const { business, label } = useScope();
  const { user } = useAuth();
  const { data, loading, error, reload } = useResource('/transactions/activities', { business, k: refreshKey });

  const rows = (data || []).map((a) => ({
    id: a.id,
    assetCode: a.asset.code,
    typeName: a.asset.assetType.name,
    type: a.type,
    date: a.date,
    description: a.description,
    vendorName: a.vendor?.name || '—',
    approver: a.approvedBy.name,
    voucher: a.voucherRef || '—',
    cost: a.voidedAt ? 0 : Number(a.cost),
    voidedAt: a.voidedAt,
    voidReason: a.voidReason,
  }));

  return (
    <DataTable
      title={title} sub={sub} rows={rows} loading={loading} error={error} onRetry={reload}
      searchKeys={['assetCode', 'description', 'vendorName']}
      scopeLabel={label}
      defaultSort="date" defaultDir="desc"
      filters={[{
        id: 'type', label: 'All activity types', get: (r) => r.type,
        options: [
          { value: 'REPAIR', label: 'Repair' },
          { value: 'SELL', label: 'Sell' },
          { value: 'SCRAP', label: 'Scrap' },
        ],
      }]}
      columns={[
        { key: 'assetCode', label: 'Asset code', cls: 'code', render: (r) => struck(r, r.assetCode) },
        { key: 'typeName', label: 'Category' },
        {
          key: 'type', label: 'Activity',
          render: (r) => <Pill tone={ACTIVITY_TONE[r.type]}>{titleCase(r.type)}</Pill>,
          csv: (r) => titleCase(r.type),
        },
        { key: 'date', label: 'Date', render: (r) => fdate(r.date), sortValue: (r) => r.date },
        { key: 'description', label: 'Detail', cls: 'wrap' },
        { key: 'vendorName', label: 'Vendor' },
        { key: 'approver', label: 'Approved by' },
        //{ key: 'voucher', label: 'Voucher', cls: 'code' },
        { key: 'cost', label: `Amount (${CUR})`, cls: 'money', total: true, render: (r) => struck(r, money(r.cost)) },
        ...(user?.role === 'ADMIN' ? [{
          key: 'id', label: '', sortable: false, csv: () => '',
          render: (r) => <VoidButton row={r} path={(x) => `/transactions/activities/${x.id}/void`} onDone={reload} />,
        }] : []),
      ]}
      empty={{ title: 'No activity logged', body: 'Repairs, sales and scraps appear here once recorded.' }}
    />
  );
}

/* ========================================================================== */
/* Movement                                                                    */
/* ========================================================================== */
export function MovementRegister({ title, sub, refreshKey, simple }) {
  const { business, label } = useScope();
  const { user } = useAuth();
  const ref = useReference();
  const { data, loading, error, reload } = useResource('/transactions/movements', { business, k: refreshKey });

  const rows = (data || []).map((m) => ({
    id: m.id,
    assetCode: m.asset.code,
    typeName: m.asset.assetType.name,
    date: m.date,
    fromName: m.fromStation.name,
    toName: m.toStation.name,
    toStationId: m.toStationId,
    fromCo: m.fromCompany.short,
    toCo: m.toCompany.short,
    toEmployee: m.toEmployee?.name,
    fromCustodian: m.custodianSnapshotCaptured
      ? m.fromEmployeeName || 'Unassigned'
      : m.fromEmployeeName || '—',
    newCustodian: m.custodianSnapshotCaptured
      ? m.toEmployeeName || 'Unassigned'
      : m.toEmployee?.name || '—',
    interCompany: m.interCompany,
    description: m.description,
    approver: m.approvedBy.name,
    jv: m.jvRef || '—',
    cost: m.voidedAt ? 0 : Number(m.cost),
    voidedAt: m.voidedAt,
    voidReason: m.voidReason,
  }));

  return (
    <DataTable
      title={title} sub={sub} rows={rows} loading={loading} error={error} onRetry={reload}
      searchKeys={['assetCode', 'description', 'fromName', 'toName', 'fromCustodian', 'newCustodian']}
      scopeLabel={label}
      defaultSort="date" defaultDir="desc"
      filters={simple ? [] : [{
        id: 'to', label: 'All destinations', get: (r) => r.toStationId,
        options: (ref.stations || []).map((s) => ({ value: s.id, label: s.name })),
      }]}
      columns={[
        { key: 'assetCode', label: 'Asset code', cls: 'code', render: (r) => struck(r, r.assetCode) },
        { key: 'date', label: 'Date', render: (r) => fdate(r.date), sortValue: (r) => r.date },
        // The Move an asset page ("simple") hides the station and JV columns.
        ...(simple ? [] : [
          { key: 'fromName', label: 'From' },
          { key: 'toName', label: 'To' },
        ]),
        {
          key: 'toCo', label: 'Company',
          render: (r) => (r.interCompany ? <Pill tone="info">{r.fromCo} → {r.toCo}</Pill> : r.toCo),
          csv: (r) => (r.interCompany ? `${r.fromCo} to ${r.toCo}` : r.toCo),
        },
        { key: 'fromCustodian', label: 'Previous custodian', render: (r) => r.fromCustodian || '—' },
        { key: 'newCustodian', label: 'New custodian', render: (r) => r.newCustodian || '—' },
        { key: 'description', label: 'Reason', cls: 'wrap' },
        { key: 'approver', label: 'Approved by' },
        //...(simple ? [] : [{ key: 'jv', label: 'JV ref', cls: 'code' }]),
        { key: 'cost', label: `Cost (${CUR})`, cls: 'money', total: true, render: (r) => struck(r, money(r.cost)) },
        ...(user?.role === 'ADMIN' ? [{
          key: 'id', label: '', sortable: false, csv: () => '',
          render: (r) => <VoidButton row={r} path={(x) => `/transactions/movements/${x.id}/void`} onDone={reload} />,
        }] : []),
      ]}
      empty={{ title: 'No movements yet', body: 'Relocations and inter company transfers are listed here.' }}
    />
  );
}

/* ========================================================================== */
/* Disposal                                                                    */
/* ========================================================================== */
export function DisposalRegister({ title, sub, refreshKey }) {
  const { business, label } = useScope();
  const { user } = useAuth();
  const { data, loading, error, reload } = useResource('/transactions/disposals', { business, k: refreshKey });

  const rows = (data || []).map((d) => ({
    id: d.id,
    assetCode: d.asset.code,
    typeName: d.asset.assetType.name,
    date: d.date,
    description: d.description,
    approver: d.approvedBy.name,
    origCost: Number(d.asset.cost),
    writtenOut: d.voidedAt ? 0 : Number(d.writtenOut),
    cost: d.voidedAt ? 0 : Number(d.cost),
    voidedAt: d.voidedAt,
    voidReason: d.voidReason,
  }));

  return (
    <DataTable
      title={title} sub={sub} rows={rows} loading={loading} error={error} onRetry={reload}
      searchKeys={['assetCode', 'description']}
      scopeLabel={label}
      defaultSort="date" defaultDir="desc"
      columns={[
        { key: 'assetCode', label: 'Asset code', cls: 'code', render: (r) => struck(r, r.assetCode) },
        { key: 'typeName', label: 'Category' },
        { key: 'date', label: 'Disposed', render: (r) => fdate(r.date), sortValue: (r) => r.date },
        { key: 'description', label: 'Note', cls: 'wrap' },
        { key: 'approver', label: 'Approved by' },
        { key: 'origCost', label: `Cost (${CUR})`, cls: 'money', total: true, render: (r) => money(r.origCost) },
        { key: 'writtenOut', label: `Written out (${CUR})`, cls: 'money', total: true, render: (r) => money(r.writtenOut) },
        { key: 'cost', label: `Recovery (${CUR})`, cls: 'money', total: true, render: (r) => struck(r, money(r.cost)) },
        ...(user?.role === 'ADMIN' ? [{
          key: 'id', label: '', sortable: false, csv: () => '',
          render: (r) => <VoidButton row={r} path={(x) => `/transactions/disposals/${x.id}/void`} onDone={reload} />,
        }] : []),
      ]}
      empty={{ title: 'Nothing disposed', body: 'Disposals are listed here once recorded.' }}
    />
  );
}

/* ========================================================================== */
/* Asset listing, shared by the entry page and the master report               */
/* ========================================================================== */
export function AssetRegister({ title, sub, rows, loading, error, reload, compact, refKit, onEdit, showLaptopName = true }) {
  const { label } = useScope();
  const { user } = useAuth();
  const canWrite = ['ADMIN', 'CONTROLLER'].includes(user?.role);

  const isAdmin = user?.role === 'ADMIN';

  const actions = (canWrite || isAdmin) ? [{
    key: 'actions', label: '', sortable: false, csv: () => '', cls: 'act',
    render: (r) => (
      <AssetActionMenu
        row={r}
        canWrite={canWrite}
        isAdmin={isAdmin}
        onEdit={onEdit}
        onChanged={reload}
      />
    ),
  }] : [];

  const wide = [
    { key: 'code', label: 'Asset code', cls: 'code' },
    { key: 'typeName', label: 'Category' },
    { key: 'laptopName', label: 'Laptop name' },
    { key: 'detail', label: 'Description', cls: 'wrap' },
    { key: 'stationName', label: 'Station' },
    { key: 'custodian', label: 'Custodian' },
    { key: 'custodianEmail', label: 'Custodian work email' },
    { key: 'procurementDate', label: 'Acquired', render: (r) => fdate(r.procurementDate), sortValue: (r) => r.procurementDate },
    { key: 'cost', label: 'Cost', cls: 'money', total: true, render: (r) => money(r.cost) },
    { key: 'nbv', label: 'Book value', cls: 'money', total: true, render: (r) => money(r.nbv) },
    { key: 'status', label: 'Status', render: (r) => <StatusPill status={r.status} />, csv: (r) => STATUS[r.status]?.label },
  ];

  // The compact table leaves out acquired date and station.
  const short = wide.filter((c) =>
    c.key !== 'procurementDate' &&
    c.key !== 'stationName' &&
    (showLaptopName || c.key !== 'laptopName')
  );

  return (
    <DataTable
      title={title} sub={sub} rows={rows} loading={loading} error={error} onRetry={reload}
      searchKeys={['code', 'laptopName', 'detail', 'custodian', 'custodianEmail', 'stationName', 'vendorName']}
      scopeLabel={label}
      defaultSort="code"
      filters={compact ? [] : [
        { id: 'type', label: 'All categories', get: (r) => r.typeId, options: (refKit?.assetTypes || []).map((t) => ({ value: t.id, label: t.name })) },
        { id: 'stn', label: 'All stations', get: (r) => r.stationId, options: (refKit?.stations || []).map((s) => ({ value: s.id, label: s.name })) },
        { id: 'st', label: 'All statuses', get: (r) => r.status, options: Object.entries(STATUS).map(([value, m]) => ({ value, label: m.label })) },
      ]}
      columns={[...(compact ? short : wide), ...actions]}
      empty={{ title: 'The register is empty', body: 'Register your first asset to build the listing.' }}
    />
  );
}