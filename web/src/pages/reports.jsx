import { useSearchParams } from 'react-router-dom';
import { useResource } from '../lib/useResource.js';
import { DataTable } from '../components/DataTable.jsx';
import { PageHead, Pill, StatStrip, StatusPill } from '../components/ui.jsx';
import { ActivityRegister, DisposalRegister, MovementRegister } from '../components/registers.jsx';
import { AssetCredentialsAction } from '../components/AssetCredentialsForm.jsx';
import { useAuth, useReference, useScope } from '../components/Shell.jsx';
import { CUR, fdate, money, STATUS, titleCase } from '../lib/format.js';

function ReportPage({ eyebrow, title, description, strip, children }) {
  return (
    <div>
      <PageHead eyebrow={eyebrow} title={title} description={description} />
      {strip}
      {children}
    </div>
  );
}

const sum = (rows, key) => rows.reduce((s, r) => s + (Number(r[key]) || 0), 0);

/* ========================================================================== */
/* RP-01  Asset category                                                       */
/* ========================================================================== */
export function CategoryReport() {
  const { business, label } = useScope();
  const { data, loading, error, reload } = useResource('/reports/category', { business });
  const rows = data || [];

  return (
    <ReportPage
      eyebrow="Reports · RP-01"
      title="Asset category report"
      description="The register rolled up by category. Use it to see where capital is concentrated and how much of it has already been written down."
      strip={
        <StatStrip
          items={[
            ['Categories in use', rows.length],
          ]}
        />
      }
    >
      <DataTable
        title="Category summary" sub="Depreciation calculated to today."
        rows={rows} loading={loading} error={error} onRetry={reload}
        scopeLabel={label} defaultSort="count" defaultDir="desc"
        columns={[
          { key: 'code', label: 'Prefix', cls: 'code' },
          { key: 'name', label: 'Category' },
          //{ key: 'rate', label: 'Rate', cls: 'num', render: (r) => `${r.rate}%` },
          { key: 'count', label: 'Assets', cls: 'num', total: true },
          { key: 'live', label: 'In service', cls: 'num', total: true },
          //{ key: 'cost', label: 'Gross cost', cls: 'money', total: true, render: (r) => money(r.cost) },
          //{ key: 'accumulated', label: 'Accum. dep.', cls: 'money', total: true, render: (r) => money(r.accumulated) },
          //{ key: 'nbv', label: 'Net book value', cls: 'money', total: true, render: (r) => money(r.nbv) },
          //{ key: 'annual', label: 'Annual charge', cls: 'money', total: true, render: (r) => money(r.annual) },
        ]}
        empty={{ title: 'No categories in scope', body: 'Register an asset to populate this report.' }}
      />
    </ReportPage>
  );
}

/* ========================================================================== */
/* RP-02  Asset management                                                     */
/* ========================================================================== */
export function SummaryReport() {
  const { business, label } = useScope();
  const { data, loading, error, reload } = useResource('/reports/summary', { business });
  const { data: overview } = useResource('/reports/overview', { business });
  const rows = data || [];

  const gross = sum(rows, 'cost');
  const nbv = sum(rows, 'nbv');

  return (
    <ReportPage
      eyebrow="Reports · RP-02"
      title="Asset management"
      description="A control view by company. Service spend is repair cost only, so it never inflates book value."
      strip={
        <StatStrip
          items={[
            ['Assets in service', overview?.totals.liveCount ?? '—'],
            //['Average age', overview ? `${overview.totals.averageAgeYears} yrs` : '—'],
            //['Value retained', gross ? `${Math.round((nbv / gross) * 100)}%` : '—'],
            //['Repair spend logged', `${CUR} ${money(sum(rows, 'serviceSpend'))}`],
          ]}
        />
      }
    >
      <DataTable
        title="Position by business" rows={rows} loading={loading} error={error} onRetry={reload}
        scopeLabel={label} defaultSort="cost" defaultDir="desc"
        columns={[
          { key: 'name', label: 'Business', render: (r) => <b style={{ fontWeight: 600 }}>{r.name}</b> },
          { key: 'count', label: 'Total assets', cls: 'num', total: true },
          { key: 'live', label: 'In service', cls: 'num', total: true },
          { key: 'repair', label: 'Under repair', cls: 'num', total: true },
          { key: 'retired', label: 'Retired', cls: 'num', total: true },
          //{ key: 'cost', label: 'Gross cost', cls: 'money', total: true, render: (r) => money(r.cost) },
          //{ key: 'nbv', label: 'Net book value', cls: 'money', total: true, render: (r) => money(r.nbv) },
          { key: 'serviceSpend', label: 'Repair spend', cls: 'money', total: true, render: (r) => money(r.serviceSpend) },
        ]}
        empty={{ title: 'Nothing to summarise', body: 'Register an asset to populate this report.' }}
      />
    </ReportPage>
  );
}

/* ========================================================================== */
/* RP-03  Asset master                                                         */
/* ========================================================================== */
export function MasterReport() {
  const { business, label } = useScope();
  const { user } = useAuth();
  const ref = useReference();
  const [params] = useSearchParams();
  const { data, loading, error, reload } = useResource('/reports/master', { business });

  const q = params.get('q');
  let rows = data || [];
  if (q) {
    const needle = q.toLowerCase();
    rows = rows.filter((r) =>
      [r.code, r.laptopName, r.detail, r.custodian, r.custodianEmail, r.stationName, r.vendorName, r.voucher]
        .some((v) => String(v ?? '').toLowerCase().includes(needle))
    );
  }

  return (
    <ReportPage
      eyebrow="Reports · RP-03"
      title="Asset master"
      description="One line per asset. This is the listing to hand an auditor, or to work from during a physical count."
    >
      <DataTable
        title={q ? `Asset master · matching “${q}”` : 'Asset master'}
        sub="Sort any column. Export gives you exactly what is shown."
        rows={rows} loading={loading} error={error} onRetry={reload}
        scopeLabel={label} defaultSort="code"
        searchKeys={['code', 'laptopName', 'detail', 'custodian', 'custodianEmail', 'stationName', 'vendorName']}
        filters={[
          { id: 'type', label: 'All categories', get: (r) => r.typeId, options: (ref.assetTypes || []).map((t) => ({ value: t.id, label: t.name })) },
          //{ id: 'stn', label: 'All stations', get: (r) => r.stationId, options: (ref.stations || []).map((s) => ({ value: s.id, label: s.name })) },
          { id: 'st', label: 'All statuses', get: (r) => r.status, options: Object.entries(STATUS).map(([value, m]) => ({ value, label: m.label })) },
        ]}
        columns={[
          { key: 'code', label: 'Asset code', cls: 'code' },
          { key: 'typeName', label: 'Category' },
          { key: 'laptopName', label: 'Laptop name' },
          { key: 'detail', label: 'Description', cls: 'wrap' },
          //{ key: 'stationName', label: 'Station' },
          { key: 'custodian', label: 'Custodian' },
          { key: 'custodianEmail', label: 'Custodian work email' },
          { key: 'procurementDate', label: 'Acquired', render: (r) => fdate(r.procurementDate), sortValue: (r) => r.procurementDate },
          { key: 'cost', label: 'Cost', cls: 'money', total: true, render: (r) => money(r.cost) },
          //{ key: 'nbv', label: 'Book value', cls: 'money', total: true, render: (r) => money(r.nbv) },
          { key: 'status', label: 'Status', render: (r) => <StatusPill status={r.status} />, csv: (r) => STATUS[r.status]?.label },
          ...(user?.role === 'ADMIN' ? [{
            key: 'credentials', label: '', sortable: false, csv: () => '',
            render: (r) => <AssetCredentialsAction code={r.code} />,
          }] : []),
        ]}
        empty={{ title: 'The register is empty', body: 'Register your first asset to build the master listing.' }}
      />
    </ReportPage>
  );
}

/* ========================================================================== */
/* RP-07  Asset master detail                                                  */
/* ========================================================================== */
export function DetailReport() {
  const { business, label } = useScope();
  const ref = useReference();
  const { data, loading, error, reload } = useResource('/reports/master', { business });

  return (
    <ReportPage
      eyebrow="Reports · RP-07"
      title="Asset master detail"
      description="Everything held against each asset, including procurement paperwork and the depreciation position. Wide by design, so export it rather than reading it on screen."
    >
      <DataTable
        title="Full asset detail"
        rows={data || []} loading={loading} error={error} onRetry={reload}
        scopeLabel={label}
        searchKeys={['code', 'laptopName', 'detail', 'custodianEmail', 'voucher', 'vendorName', 'office']}
        groupBy={(r) => r.typeName}
        filters={[{ id: 'type', label: 'All categories', get: (r) => r.typeId, options: (ref.assetTypes || []).map((t) => ({ value: t.id, label: t.name })) }]}
        columns={[
          { key: 'code', label: 'Asset code', cls: 'code' },
          { key: 'businessName', label: 'Business' },
          { key: 'laptopName', label: 'Laptop name' },
          { key: 'detail', label: 'Description', cls: 'wrap' },
          { key: 'custodian', label: 'Custodian' },
          { key: 'vendorName', label: 'Vendor' },
          //{ key: 'voucher', label: 'PO ref', cls: 'code' },
          { key: 'procurementDate', label: 'Acquired', render: (r) => fdate(r.procurementDate), sortValue: (r) => r.procurementDate },
          { key: 'approver', label: 'Approved by' },
          { key: 'custodianEmail', label: 'Custodian work email' },
          //{ key: 'office', label: 'Location', cls: 'wrap' },
          { key: 'cost', label: 'Cost', cls: 'money', total: true, render: (r) => money(r.cost) },
          //{ key: 'depRate', label: 'Rate', cls: 'num', render: (r) => `${r.depRate}%` },
          //{ key: 'annual', label: 'Annual', cls: 'money', total: true, render: (r) => money(r.annual) },
          //{ key: 'accum', label: 'Accum.', cls: 'money', total: true, render: (r) => money(r.accum) },
          //{ key: 'nbv', label: 'Book value', cls: 'money', total: true, render: (r) => money(r.nbv) },
          { key: 'status', label: 'Status', render: (r) => <StatusPill status={r.status} />, csv: (r) => STATUS[r.status]?.label },
        ]}
        empty={{ title: 'The register is empty', body: 'Register an asset to populate this report.' }}
      />
    </ReportPage>
  );
}

/* ========================================================================== */
/* RP-04 / RP-05 / RP-06                                                       */
/* ========================================================================== */
export const MovementReport = () => (
  <ReportPage
    eyebrow="Reports · RP-04"
    title="Asset movement report"
    description="Every relocation and inter company transfer, newest first. Transfers between companies are flagged so finance can tie them to a journal voucher."
  >
    <MovementRegister title="Movement register" sub="Filter by destination to prepare a site handover list." />
  </ReportPage>
);

export const ActivityReport = () => (
  <ReportPage
    eyebrow="Reports · RP-05"
    title="Repair, sell and scrap report"
    description="Service and write-off history. Repair spend here is expensed, so it never appears in the book value figures elsewhere."
  >
    <ActivityRegister title="Activity register" sub="Filter by activity type to separate maintenance from write-offs." />
  </ReportPage>
);

export const DisposalReport = () => (
  <ReportPage
    eyebrow="Reports · RP-06"
    title="Disposal report"
    description="Assets written out of the books, with the value removed and anything recovered against them."
  >
    <DisposalRegister title="Disposal register" sub="Compare written out against recovery to see the gain or loss on each item." />
  </ReportPage>
);

/* ========================================================================== */
/* RP-08  Vendor list                                                          */
/* ========================================================================== */
export function VendorReport() {
  const { business, label } = useScope();
  const { data, loading, error, reload } = useResource('/reports/vendors', { business });

  return (
    <ReportPage
      eyebrow="Reports · RP-08"
      title="Vendor list"
      description="Suppliers ranked by everything spent through them, capital and service combined."
    >
      <DataTable
        title="Vendors and spend"
        rows={data || []} loading={loading} error={error} onRetry={reload}
        scopeLabel={label} defaultSort="total" defaultDir="desc"
        searchKeys={['name', 'description', 'contact', 'ntn']}
        columns={[
          { key: 'name', label: 'Vendor', render: (r) => <b style={{ fontWeight: 600 }}>{r.name}</b> },
          { key: 'description', label: 'Supplies', cls: 'wrap' },
          { key: 'contact', label: 'Contact', cls: 'num' },
          { key: 'ntn', label: 'N.T.N.', cls: 'code', render: (r) => r.ntn || '—' },
          { key: 'address', label: 'Address', cls: 'wrap' },
          { key: 'assets', label: 'Assets', cls: 'num', total: true },
          { key: 'jobs', label: 'Jobs', cls: 'num', total: true },
          { key: 'capital', label: 'Capital spend', cls: 'money', total: true, render: (r) => money(r.capital) },
          { key: 'service', label: 'Service spend', cls: 'money', total: true, render: (r) => money(r.service) },
          { key: 'total', label: 'Total', cls: 'money', total: true, render: (r) => money(r.total) },
        ]}
        empty={{ title: 'No vendors on file', body: 'Add a supplier from master data.' }}
      />
    </ReportPage>
  );
}

/* ========================================================================== */
/* RP-09  Station and location                                                 */
/* ========================================================================== */
export function StationReport() {
  const { business, label } = useScope();
  const ref = useReference();
  const { data, loading, error, reload } = useResource('/reports/stations', { business });

  return (
    <ReportPage
      eyebrow="Reports · RP-09"
      title="Station and location report"
      description="Where the assets physically are. Run this before a stock count and give each site their own filtered export."
    >
      <DataTable
        title="Assets by station"
        rows={data || []} loading={loading} error={error} onRetry={reload}
        scopeLabel={label} defaultSort="nbv" defaultDir="desc"
        searchKeys={['name', 'city', 'address']}
        filters={[{ id: 'biz', label: 'All businesses', get: (r) => r.businessId, options: (ref.businesses || []).map((b) => ({ value: b.id, label: b.name })) }]}
        columns={[
          { key: 'name', label: 'Station', render: (r) => <b style={{ fontWeight: 600 }}>{r.name}</b> },
          { key: 'type', label: 'Type', render: (r) => <Pill tone="info">{titleCase(r.type)}</Pill>, csv: (r) => titleCase(r.type) },
          { key: 'businessName', label: 'Business' },
          { key: 'city', label: 'City' },
          { key: 'address', label: 'Address', cls: 'wrap' },
          { key: 'count', label: 'Assets', cls: 'num', total: true },
          { key: 'live', label: 'In service', cls: 'num', total: true },
          { key: 'movesIn', label: 'Moves in', cls: 'num', total: true },
          { key: 'cost', label: 'Gross cost', cls: 'money', total: true, render: (r) => money(r.cost) },
          { key: 'nbv', label: 'Book value', cls: 'money', total: true, render: (r) => money(r.nbv) },
        ]}
        empty={{ title: 'No stations on file', body: 'Add a site from master data.' }}
      />
    </ReportPage>
  );
}
