import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { useResource } from '../lib/useResource.js';
import { Form } from '../components/Form.jsx';
import { Card, HintBox, Icon, PageHead, Pill, StatusPill, useToast } from '../components/ui.jsx';
import { TagPlate } from '../components/TagPlate.jsx';
import { DepreciationCard } from '../components/DepreciationCard.jsx';
import { ActivityRegister, AssetRegister, DisposalRegister, MovementRegister } from '../components/registers.jsx';
import { EditingBanner } from '../components/RowActions.jsx';
import { useAuth, useReference, useScope } from '../components/Shell.jsx';
import { WriteGuard } from '../components/WriteGuard.jsx';
import { CUR, fdate, money, money2, today } from '../lib/format.js';

/* ========================================================================== */
/* TX-01  Register an asset                                                    */
/* ========================================================================== */
export function RegisterAssetPage() {
  const toast = useToast();
  const ref = useReference();
  const { business } = useScope();
  const { user } = useAuth();

  const [values, setValues] = useState({});
  const [tick, setTick] = useState(0);
  const [editing, setEditing] = useState(null);
  const [selectedAssetCategory, setSelectedAssetCategory] = useState(null);
  const [categoryAction, setCategoryAction] = useState(null);
  const [categoryActionBusy, setCategoryActionBusy] = useState(false);

  const { data: assets, loading, error, reload } = useResource('/assets', { business, k: tick });

  const startEdit = (row) => {
    const full = (assets || []).find((a) => a.code === row.code);
    if (!full) return;
    setEditing(full);
    setTick((n) => n + 1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const cancelEdit = () => { setEditing(null); setTick((n) => n + 1); };

  // The code comes from the asset code on the item, typed or scanned in.
  const typedCode = String(values.code ?? editing?.code ?? '').trim().toUpperCase();
  const code = /^[A-Z0-9][A-Z0-9.-]*$/.test(typedCode) ? typedCode : null;

  // Asset types are per business (LAP-XG, LAP-HOO), so only offer the ones that
  // match the company picked on the form.
  const bizShort = ref.businessById?.[values.businessId]?.short;
  const typeOptions = (ref.opt?.assetTypes || []).filter((o) => {
    if (!bizShort) return true;
    const code = ref.typeById?.[o.value]?.code || '';
    const i = code.lastIndexOf('-');
    return i < 0 || code.slice(i + 1) === bizShort;
  });

  const type = ref.typeById?.[values.assetTypeId];
  const isComputerAccessories = (assetTypeId) =>
    ref.typeById?.[assetTypeId]?.name?.trim().toLowerCase() === 'computer accessories';
  const showComputerFields = isComputerAccessories(values.assetTypeId || editing?.assetTypeId);
  const employee = ref.employeeById?.[values.employeeId];
  const biz = ref.businessById?.[values.businessId];

  const registeredAssets = useMemo(
    () => (assets || []).map(toRow),
    [assets]
  );

  const categoryBusinessShort = business ? ref.businessById?.[business]?.short : '';
  const assetCategories = useMemo(() => {
    const categories = new Map();
    const assetCounts = new Map();

    for (const row of registeredAssets) {
      assetCounts.set(row.typeId, (assetCounts.get(row.typeId) || 0) + 1);
    }

    for (const assetType of ref.assetTypes || []) {
      const code = assetType.code || '';
      const separator = code.lastIndexOf('-');
      if (categoryBusinessShort && separator >= 0 && code.slice(separator + 1) !== categoryBusinessShort) continue;

      const name = String(assetType.name || '').trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (!categories.has(key)) categories.set(key, { key, name, typeIds: new Set(), types: [], count: 0 });

      const category = categories.get(key);
      category.typeIds.add(assetType.id);
      category.types.push(assetType);
      category.count += assetCounts.get(assetType.id) || 0;
    }

    return [...categories.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [categoryBusinessShort, ref.assetTypes, registeredAssets]);
  const activeCategory = assetCategories.find((category) => category.key === selectedAssetCategory);
  const categoryMoveTargets = categoryAction?.kind === 'move'
    ? assetCategories.filter((target) =>
      target.key !== categoryAction.category.key &&
      categoryAction.category.types.every((sourceType) =>
        target.types.some((targetType) =>
          targetType.code.slice(targetType.code.lastIndexOf('-') + 1) ===
          sourceType.code.slice(sourceType.code.lastIndexOf('-') + 1)
        )
      )
    )
    : [];
  const categoryAssets = activeCategory
    ? registeredAssets.filter((row) => activeCategory.typeIds.has(row.typeId))
    : [];
  const canManageCategories = ['ADMIN', 'CONTROLLER'].includes(user?.role);
  const canDeleteCategories = user?.role === 'ADMIN';

  async function renameCategory(values) {
    const category = categoryAction.category;
    await api.patch('/master/asset-types/rename', {
      assetTypeIds: [...category.typeIds],
      name: values.name.trim(),
    });
    await Promise.all([ref.reload(), reload()]);
    toast('Category updated', `${values.name.trim()} saved.`);
    setCategoryAction(null);
  }

  async function moveCategoryAssets(values) {
    const source = categoryAction.category;
    const target = assetCategories.find((category) => category.key === values.targetCategory);
    if (!target) throw new Error('Choose a destination category.');

    const moves = source.types.map((sourceType) => ({
      sourceTypeId: sourceType.id,
      targetTypeId: target.types.find((targetType) =>
        targetType.code.slice(targetType.code.lastIndexOf('-') + 1) ===
        sourceType.code.slice(sourceType.code.lastIndexOf('-') + 1)
      )?.id,
    }));
    if (moves.some((move) => !move.targetTypeId)) throw new Error('This category is not available for every business in this view.');

    const result = await api.post('/master/asset-types/move-assets', { moves });
    await Promise.all([ref.reload(), reload()]);
    toast('Assets moved', `${result.moved} ${result.moved === 1 ? 'asset' : 'assets'} moved to ${target.name}.`);
    setCategoryAction(null);
  }

  async function deleteCategory() {
    if (!categoryAction) return;
    setCategoryActionBusy(true);
    try {
      const { category } = categoryAction;
      await api.post('/master/asset-types/delete-empty', {
        assetTypeIds: [...category.typeIds],
      });
      await Promise.all([ref.reload(), reload()]);
      toast('Category deleted', `${category.name} removed.`);
      if (selectedAssetCategory === category.key) setSelectedAssetCategory(null);
      setCategoryAction(null);
    } catch (err) {
      toast('Could not delete category', err.message, true);
    } finally {
      setCategoryActionBusy(false);
    }
  }

  return (
    <div>
      <PageHead
        eyebrow="Transactions · TX-01"
        title="Register an asset"
        description="Saving issues a permanent asset code. If known, the procurement date starts the depreciation clock. Print the tag on the right and fix it to the item."
      />

      <div className="split">
        <div>
          {editing && <EditingBanner label={editing.code} onCancel={cancelEdit} />}
          <WriteGuard>
            <Form
              key={`${editing?.code || 'new'}-${tick}`}
              cardTitle={editing ? `Edit ${editing.code}` : 'Asset details'}
              cardSub={editing
                ? 'Correcting cost, rate or procurement date rewrites every past report, so those three need a written reason.'
                : 'Enter the asset code. Its QR code will be generated automatically. Fields marked * are required.'}
              submitLabel={editing ? 'Save changes' : 'Register asset'}
              initial={editing ? {
                code: editing.code,
                assetTypeId: editing.assetTypeId,
                businessId: editing.businessId,
                employeeId: editing.employeeId || '',
                procurementDate: editing.procurementDate ? String(editing.procurementDate).slice(0, 10) : '',
                procureCompanyId: editing.procureCompanyId,
                vendorId: editing.vendorId || '',
                approvedById: editing.approvedById,
                laptopName: editing.laptopName || '',
                detail: editing.detail || '',
                cost: editing.cost,
                status: ['ACTIVE', 'IDLE'].includes(editing.status) ? editing.status : 'ACTIVE',
                createdDate: String(editing.createdDate).slice(0, 10),
                userPassword: '',
              } : { status: 'ACTIVE', businessId: business || '' }}
              onChange={setValues}
              fields={[
                {
                  name: 'code', label: 'Asset code', type: 'text', required: true, mono: true, span: 3,
                  noEnter: true,
                  placeholder: type
                    ? `Scan or type the code on the sticker, e.g. ${type.code}-0001`
                    : 'Scan or type the code on the sticker, e.g. LAP-XG-0001',
                  hint: editing
                    ? 'The code on the sticker cannot be changed once the asset is registered.'
                    : type
                      ? `Must start with ${type.code}- because the asset type is ${type.name} (${type.code}). Each code can be used only once.`
                      : 'Must start with the asset type prefix, e.g. LAP-XG-0001. Each code can be used only once.',
                  disabled: Boolean(editing),
                  validate: (v, all) => {
                    const val = String(v || '').trim().toUpperCase();
                    if (!val) return 'Enter the asset code.';
                    if (!/^[A-Z0-9][A-Z0-9.-]*$/.test(val)) return 'Use letters, digits, dash or dot only. No spaces.';
                    if (val.length > 40) return 'Keep the code under 40 characters.';
                    const t = ref.typeById?.[all?.assetTypeId];
                    if (!editing && t && !(val.startsWith(`${t.code}-`) && val.length > t.code.length + 1)) {
                      return `The code must start with ${t.code}- for this asset type, e.g. ${t.code}-0001.`;
                    }
                    return null;
                  },
                },
                {
                  name: 'assetTypeId', label: 'Asset type', type: 'select', required: true, options: typeOptions, placeholder: 'Select a category',
                  validate: (v, all) => {
                    const code = ref.typeById?.[v]?.code || '';
                    const short = ref.businessById?.[all?.businessId]?.short;
                    const i = code.lastIndexOf('-');
                    return short && i > 0 && code.slice(i + 1) !== short ? `${code} belongs to another business. Pick a ${short} type.` : null;
                  },
                },
                { name: 'businessId', label: 'Business', type: 'select', required: true, options: ref.opt?.businesses || [], placeholder: 'Which company owns it' },
                {
                  name: 'employeeId', label: 'Custodian', type: 'select', optional: true,
                  options: ref.opt?.employees || [], placeholder: 'Leave blank if unassigned',
                  hint: 'You can assign a custodian later by editing this asset.',
                },
                {
                  name: 'procurementDate', label: 'Procurement date', type: 'date', optional: true, noFuture: true,
                  hint: 'Leave blank if unknown. Depreciation starts once a procurement date is recorded.',
                  validate: (v) => (v > today() ? 'Procurement cannot be in the future.' : null),
                },
                { name: 'procureCompanyId', label: 'Procured by', type: 'select', required: true, options: ref.opt?.businesses || [], placeholder: 'Company that paid' },
                { name: 'vendorId', label: 'Vendor', type: 'select', optional: true, options: ref.opt?.vendors || [], placeholder: 'Who supplied it' },
                { name: 'approvedById', label: 'Approved by', type: 'select', required: true, options: ref.opt?.authorities || [], placeholder: 'Authorising officer' },

                { type: 'divider', label: 'Description and valuation' },

                ...(showComputerFields ? [{
                  name: 'laptopName', label: 'Laptop name', type: 'text', span: 3, optional: true,
                  placeholder: 'e.g. Dell Latitude 5440',
                }] : []),
                ...(showComputerFields && user?.role === 'ADMIN' ? [{
                  name: 'userPassword', label: 'User Password', type: 'password', span: 3, optional: true,
                  maxLength: 500,
                  placeholder: 'Saved encrypted in Credentials',
                  hint: 'Leave blank to keep the current password. Saved encrypted; only Admins can manage credentials.',
                }] : []),
                {
                  name: 'detail', label: 'Asset description', type: 'textarea', span: 3, optional: true,
                  placeholder: 'Make, model, serial number, configuration, registration number',
                  hint: 'Write what an auditor would need to identify this exact item on a shelf.',
                },
                {
                  name: 'cost', label: 'Asset cost', type: 'money', optional: true, prefix: CUR, placeholder: 'Leave blank if unknown',
                  hint: 'Optional. Leave blank if the purchase price is not available.',
                },
                {
                  name: 'status', label: 'Status', type: 'seg', required: true,
                  options: [
                    { value: 'ACTIVE', label: 'In service', tone: 'ok' },
                    { value: 'IDLE', label: 'Not In Use', tone: 'mute' },
                  ],
                },
                { name: 'createdDate', label: 'Register entry date', type: 'date', optional: true, hint: 'Defaults to today if left blank.' },
              ]}
              onSubmit={async (v) => {
                const payload = { ...v };
                if (!isComputerAccessories(payload.assetTypeId)) {
                  delete payload.laptopName;
                  delete payload.userPassword;
                }

                if (editing) {
                  const saved = await api.patch(`/assets/${editing.code}`, payload);
                  toast('Asset updated', `${saved.code} saved.`);
                  setEditing(null);
                } else {
                  const created = await api.post('/assets', payload);
                  toast('Asset registered', `${created.code} is on the register.`);
                }
                setValues({});
                setTick((n) => n + 1);
                reload();
              }}
            />
          </WriteGuard>
        </div>

        <div className="ctx">
          <TagPlate
            code={code}
            org={biz?.short}
            category={type?.code}
            acquired={values.procurementDate ? fdate(values.procurementDate) : null}
            custodian={employee?.name?.split(' ').slice(0, 2).join(' ')}
            station={editing?.currentStation?.name}
          />
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-sm" style={{ flex: 1 }} onClick={() => window.print()}>
              <Icon.print /> Print tag
            </button>
          </div>
        </div>
      </div>

      <div style={{ marginTop: 18 }}>
        {activeCategory ? (
          <>
            <div className="asset-category-toolbar">
              <button className="btn btn-ghost" type="button" onClick={() => setSelectedAssetCategory(null)}>
                <Icon.chev style={{ transform: 'rotate(180deg)' }} /> All categories
              </button>
              <div>
                <h3>{activeCategory.name}</h3>
                <p>{loading ? 'Loading assets...' : `${activeCategory.count} registered ${activeCategory.count === 1 ? 'asset' : 'assets'}`}</p>
              </div>
            </div>
            <AssetRegister
              title="All registered assets"
              sub={activeCategory.name}
              rows={categoryAssets} loading={loading} error={error} reload={reload}
              compact
              refKit={ref}
              onEdit={startEdit}
              showLaptopName={activeCategory.name.trim().toLowerCase() === 'computer accessories'}
            />
          </>
        ) : (
          <Card title="All registered assets" sub="Choose a category to see its registered assets.">
            {assetCategories.length ? (
              <>
                {error && (
                  <div className="asset-category-load-error">
                    Asset counts could not be loaded. Retry before moving or deleting categories.
                    <button className="btn btn-sm" type="button" onClick={reload}>Try again</button>
                  </div>
                )}
                <div className="asset-category-grid">
                  {assetCategories.map((category) => (
                    <div className="asset-category-card" key={category.key}>
                      <button
                        className="asset-category-open"
                        type="button"
                        onClick={() => setSelectedAssetCategory(category.key)}
                      >
                        <span className="asset-category-card-icon"><Icon.box /></span>
                        <span className="asset-category-card-copy">
                          <strong>{category.name}</strong>
                          <small>{loading ? 'Loading assets...' : `${category.count} ${category.count === 1 ? 'asset' : 'assets'}`}</small>
                        </span>
                        <Icon.chev />
                      </button>
                      {canManageCategories && (
                        <div className="asset-category-actions">
                          <button className="btn btn-sm" type="button" onClick={() => setCategoryAction({ kind: 'edit', category })}>
                            Edit
                          </button>
                          <button
                            className="btn btn-sm"
                            type="button"
                            disabled={loading || Boolean(error) || !category.count}
                            title={loading ? 'Wait for asset counts to load' : error ? 'Retry loading assets first' : category.count ? 'Move assets to another category' : 'This category has no assets to move'}
                            onClick={() => setCategoryAction({ kind: 'move', category })}
                          >
                            Move assets
                          </button>
                          {canDeleteCategories && (
                            <button
                              className="btn btn-sm btn-danger"
                              type="button"
                              disabled={loading || Boolean(error) || Boolean(category.count)}
                              title={loading ? 'Wait for asset counts to load' : error ? 'Retry loading assets first' : category.count ? 'Move all assets to another category before deleting' : 'Delete empty category'}
                              onClick={() => setCategoryAction({ kind: 'delete', category })}
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="asset-category-empty">
                {ref.ready ? 'No asset categories are available yet.' : 'Loading categories...'}
              </p>
            )}
          </Card>
        )}
      </div>
      {categoryAction && (
        <div className="modal-scrim">
          <div className="modal" role="dialog" aria-modal="true" aria-label={`${categoryAction.kind} ${categoryAction.category.name} category`}>
            <div className="modal-head">
              <div>
                <div className="eyebrow">{categoryAction.category.name}</div>
                <h3>
                  {categoryAction.kind === 'edit' ? 'Edit category'
                    : categoryAction.kind === 'move' ? 'Move assets'
                      : 'Delete category'}
                </h3>
              </div>
              <button
                className="icon-btn"
                type="button"
                disabled={categoryActionBusy}
                onClick={() => setCategoryAction(null)}
                aria-label="Close"
              >
                <Icon.x />
              </button>
            </div>
            <div className="modal-body">
              {categoryAction.kind === 'edit' && (
                <Form
                  key={`edit-${categoryAction.category.key}`}
                  initial={{ name: categoryAction.category.name }}
                  cardTitle="Category details"
                  cardSub="Changing the category name does not change existing asset codes."
                  submitLabel="Save category"
                  fields={[
                    { name: 'name', label: 'Category name', type: 'text', required: true, span: 3, placeholder: 'Enter category name' },
                  ]}
                  onSubmit={renameCategory}
                />
              )}
              {categoryAction.kind === 'move' && (
                categoryMoveTargets.length ? (
                  <Form
                    key={`move-${categoryAction.category.key}`}
                    initial={{ targetCategory: '' }}
                    cardTitle="Move all assets in this category"
                    cardSub="Existing asset codes and transaction history will stay unchanged."
                    submitLabel="Move assets"
                    fields={[
                      {
                        name: 'targetCategory', label: 'Destination category', type: 'select', required: true,
                        options: categoryMoveTargets.map((category) => ({
                          value: category.key,
                          label: `${category.name} (${category.count} ${category.count === 1 ? 'asset' : 'assets'})`,
                        })),
                        placeholder: 'Select a category',
                      },
                    ]}
                    onSubmit={moveCategoryAssets}
                  />
                ) : (
                  <div className="asset-category-empty">
                    No other active category is available for every business in this view.
                  </div>
                )
              )}
              {categoryAction.kind === 'delete' && (
                <div>
                  <p>
                    Delete the empty <b>{categoryAction.category.name}</b> category? This cannot be undone.
                  </p>
                  <p className="asset-category-empty">
                    Categories with assets must be emptied by moving those assets to another category first.
                  </p>
                  <div className="asset-category-confirm-actions">
                    <button className="btn" type="button" onClick={() => setCategoryAction(null)} disabled={categoryActionBusy}>
                      Cancel
                    </button>
                    <button className="btn btn-danger" type="button" onClick={deleteCategory} disabled={categoryActionBusy}>
                      {categoryActionBusy ? 'Deleting...' : 'Delete category'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** API asset shape → flat row for the table. */
export function toRow(a) {
  return {
    code: a.code,
    typeId: a.assetTypeId,
    typeName: a.assetType?.name,
    laptopName: a.laptopName,
    detail: a.detail,
    stationId: a.currentStationId,
    stationName: a.currentStation?.name,
    custodian: a.employee?.name || 'Unassigned',
    custodianEmail: a.employee?.email || '',
    vendorName: a.vendor?.name,
    procurementDate: a.procurementDate,
    cost: Number(a.cost),
    nbv: a.depreciation?.nbv ?? 0,
    status: a.status,
    active: a.active,
  };
}

/* ========================================================================== */
/* TX-02  Repair, sell or scrap                                                */
/* ========================================================================== */
export function ActivityPage() {
  const toast = useToast();
  const ref = useReference();
  const [tick, setTick] = useState(0);
  const { business } = useScope();
  const { data: live } = useResource('/assets', { live: 'true', business, k: tick });

  const assetOptions = (live || []).map((a) => ({ value: a.code, label: `${a.code} · ${a.assetType.name}` }));

  return (
    <div>
      <PageHead
        eyebrow="Transactions · TX-02"
        title="Repair, sell or scrap"
        description="One form, three outcomes. A repair keeps the asset live and adds cost to its service history. A sale or a scrap takes it out of service straight away."
      />

      <div className="split">
        <WriteGuard>
          <Form
            key={tick}
            cardTitle="Activity details"
            cardSub="Only assets currently on the live register can be selected."
            submitLabel="Record activity"
            initial={{ date: today(), type: 'REPAIR' }}
            fields={[
              { name: 'assetCode', label: 'Asset code', type: 'select', required: true, options: assetOptions, placeholder: 'Select an asset' },
              { name: 'date', label: 'Activity date', type: 'date', required: true, noFuture: true, validate: (v) => (v > today() ? 'Activity date cannot be in the future.' : null) },
              { name: 'approvedById', label: 'Approved by', type: 'select', required: true, options: ref.opt?.authorities || [], placeholder: 'Authorising officer' },
              {
                name: 'type', label: 'Activity type', type: 'seg', required: true,
                options: [
                  { value: 'REPAIR', label: 'Repair' },
                  { value: 'SELL', label: 'Sell' },
                  { value: 'SCRAP', label: 'Scrap' },
                ],
              },
              { name: 'cost', label: 'Activity cost or proceeds', type: 'money', prefix: CUR, optional: true, placeholder: '0', hint: 'Leave at zero for a scrap with no salvage.' },
              {
                name: 'description', label: 'What happened', type: 'textarea', span: 3, required: true,
                placeholder: 'Describe the fault, the work carried out, or the terms of the sale',
                hint: 'This is the line an auditor reads first. Be specific.',
                validate: (v) => (String(v).trim().length < 5 ? 'Add a little more detail.' : null),
              },
              { type: 'divider', label: 'Procurement' },
              { name: 'vendorId', label: 'Vendor', type: 'select', optional: true, options: ref.opt?.vendors || [], placeholder: 'Who did the work' },
              { name: 'procureById', label: 'Arranged by', type: 'select', optional: true, options: ref.opt?.employees || [], placeholder: 'Who handled it internally' },
            ]}
            onSubmit={async (v) => {
              const created = await api.post('/transactions/activities', v);
              toast(
                `${titleOf(created.type)} recorded`,
                created.type === 'REPAIR'
                  ? `Logged against ${created.asset.code}. The asset stays in service.`
                  : `${created.asset.code} has been taken out of service. Record the disposal next.`
              );
              setTick((n) => n + 1);
            }}
          />
        </WriteGuard>

        <div className="ctx">
          <Card title="What each activity does">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 12.4, color: 'var(--ink-2)', lineHeight: 1.55 }}>
              <div>
                <Pill tone="warn">Repair</Pill>
                <div style={{ marginTop: 6 }}>
                  Asset stays in service. Cost is logged against the asset but is not capitalised, so book value
                  is unchanged.
                </div>
              </div>
              <div>
                <Pill tone="violet">Sell</Pill>
                <div style={{ marginTop: 6 }}>
                  Asset is marked sold and drops out of the live register. Record the proceeds as the activity
                  cost, then post the disposal entry.
                </div>
              </div>
              <div>
                <Pill tone="danger">Scrap</Pill>
                <div style={{ marginTop: 6 }}>
                  Asset is written off. Any remaining book value becomes a loss for finance to post.
                </div>
              </div>
            </div>
          </Card>
        </div>
      </div>

      <div style={{ marginTop: 18 }}>
        <ActivityRegister title="Activity history" sub="Everything logged through this form." refreshKey={tick} />
      </div>
    </div>
  );
}

const titleOf = (t) => ({ REPAIR: 'Repair', SELL: 'Sale', SCRAP: 'Scrap' }[t] || t);

/* ========================================================================== */
/* TX-03  Move an asset                                                        */
/* ========================================================================== */
export function MovementPage() {
  const toast = useToast();
  const ref = useReference();
  const [tick, setTick] = useState(0);
  const [values, setValues] = useState({});
  const { business } = useScope();
  const { data: live } = useResource('/assets', { live: 'true', business, k: tick });

  const asset = (live || []).find((a) => a.code === values.assetCode);
  const assetOptions = (live || []).map((a) => ({ value: a.code, label: `${a.code} · ${a.assetType.name}` }));

  const interCompany = asset && values.toCompanyId && values.toCompanyId !== asset.businessId;

  return (
    <div>
      <PageHead
        eyebrow="Transactions · TX-03"
        title="Move an asset"
        description="Use this whenever an asset changes station, custodian or owning company. The from side is read from the register by the server, so you only need to say where it is going."
      />

      <div className="split">
        <WriteGuard>
          <Form
            key={tick}
            cardTitle="Movement details"
            cardSub="Record a change of custodian or location. Leave the company unchanged to reassign only the custodian."
            submitLabel="Record movement"
            initial={{ date: today() }}
            onChange={setValues}
            fields={[
              { name: 'assetCode', label: 'Asset code', type: 'select', required: true, options: assetOptions, placeholder: 'Select an asset' },
              { name: 'date', label: 'Movement date', type: 'date', required: true, noFuture: true, validate: (v) => (v > today() ? 'Movement date cannot be in the future.' : null) },
              { name: 'approvedById', label: 'Approved by', type: 'select', required: true, options: ref.opt?.authorities || [], placeholder: 'Authorising officer' },
              { name: 'toCompanyId', label: 'Transfer to company', type: 'select', optional: true, options: ref.opt?.businesses || [], placeholder: 'Leave blank to keep the same company' },
              {
                name: 'toEmployeeId', label: 'New custodian', type: 'select', optional: true, options: ref.opt?.employees || [], placeholder: 'Select a new custodian',
                hint: 'Leave blank to keep the current custodian.',
                validate: (v, all) => {
                  const a = (live || []).find((x) => x.code === all.assetCode);
                  const sameCompany = a && (!all.toCompanyId || all.toCompanyId === a.businessId);
                  const sameCustodian = !v || v === a?.employeeId;
                  return sameCompany && sameCustodian
                    ? 'Nothing changes. Pick another company or a new custodian.'
                    : null;
                },
              },
              {
                name: 'description', label: 'Reason for the move', type: 'textarea', span: 3, required: true,
                placeholder: 'Why the asset is being relocated and who requested it',
                validate: (v) => (String(v).trim().length < 5 ? 'Add a little more detail.' : null),
              },
            ]}
            onSubmit={async (v) => {
              const created = await api.post('/transactions/movements', v);
              toast(
                'Movement recorded',
                created.toEmployee
                  ? `${created.asset.code} is now assigned to ${created.toEmployee.name}. Its code and QR stay unchanged.`
                  : `${created.asset.code} is now with ${created.toCompany.name}.`
              );
              setValues({});
              setTick((n) => n + 1);
            }}
          />
        </WriteGuard>

        <div className="ctx">
          <TagPlate
            code={asset?.code}
            org={asset?.business?.short}
            category={asset?.assetType?.code}
            acquired={asset ? fdate(asset.procurementDate) : null}
            custodian={asset?.employee?.name?.split(' ')[0]}
            station={asset?.currentStation?.name}
          />

          <Card title="Movement summary">
            {!asset ? (
              <div style={{ fontSize: 12.5, color: 'var(--ink-2)' }}>
                Select an asset to see its current position.
              </div>
            ) : (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '7px 12px', alignItems: 'baseline' }}>
                  <span className="eyebrow">Now at</span>
                  <b style={{ fontWeight: 600 }}>{asset.currentStation.name}</b>
                  <span className="eyebrow">Spot</span>
                  <span>{asset.officeLocation || '—'}</span>
                  <span className="eyebrow">Custodian</span>
                  <span>{asset.employee?.name || 'Unassigned'}</span>
                  <span className="eyebrow">Book value</span>
                  <span className="mono">{CUR} {money(asset.depreciation.nbv)}</span>
                </div>
                {interCompany && (
                  <div style={{ marginTop: 14 }}>
                    <HintBox>
                      This is an <b>inter company transfer</b>. {asset.business.short} to{' '}
                      {ref.businessById?.[values.toCompanyId]?.short}. Finance will post it at net book value of{' '}
                      {CUR} {money(asset.depreciation.nbv)}.
                    </HintBox>
                  </div>
                )}
              </>
            )}
          </Card>
        </div>
      </div>

      <div style={{ marginTop: 18 }}>
        <MovementRegister title="Movement history" sub="Every relocation and transfer on record." refreshKey={tick} simple />
      </div>
    </div>
  );
}

/* ========================================================================== */
/* TX-04  Dispose of an asset                                                  */
/* ========================================================================== */
export function DisposalPage() {
  const toast = useToast();
  const ref = useReference();
  const [tick, setTick] = useState(0);
  const [values, setValues] = useState({});
  const [impact, setImpact] = useState(null);

  const { business } = useScope();
  const { data: assets } = useResource('/assets', { business, k: tick });
  const options = (assets || [])
    .filter((a) => a.status !== 'DISPOSED')
    .map((a) => ({ value: a.code, label: `${a.code} · ${a.assetType.name}` }));

  // The write-off figure comes from the server so the preview and the posted
  // entry can never disagree.
  useEffect(() => {
    let cancelled = false;
    if (!values.assetCode) { setImpact(null); return; }
    api.get(`/transactions/disposals/impact/${values.assetCode}`, { recovery: values.cost || 0 })
      .then((r) => { if (!cancelled) setImpact(r); })
      .catch(() => { if (!cancelled) setImpact(null); });
    return () => { cancelled = true; };
  }, [values.assetCode, values.cost]);

  return (
    <div>
      <PageHead
        eyebrow="Transactions · TX-04"
        title="Dispose of an asset"
        description="The final entry in an asset's life. Once disposed the record stays on file for audit but leaves the live register and stops depreciating."
      />

      <div className="split">
        <WriteGuard>
          <Form
            key={tick}
            cardTitle="Disposal details"
            cardSub="Book value is frozen at the disposal date, so re-running an old report still shows the amount actually written out."
            submitLabel="Dispose of asset"
            initial={{ date: today() }}
            onChange={setValues}
            fields={[
              { name: 'assetCode', label: 'Asset', type: 'select', required: true, options, placeholder: 'Select an asset' },
              { name: 'date', label: 'Disposal date', type: 'date', required: true, noFuture: true, validate: (v) => (v > today() ? 'Disposal date cannot be in the future.' : null) },
              { name: 'approvedById', label: 'Approved by', type: 'select', required: true, options: ref.opt?.authorities || [], placeholder: 'Authorising officer' },
              {
                name: 'description', label: 'Disposal note', type: 'textarea', span: 3, required: true,
                placeholder: 'How the asset left the business, who collected it, and what was recovered',
                hint: 'Include the buyer or contractor name where money changed hands.',
                validate: (v) => (String(v).trim().length < 5 ? 'Add a little more detail.' : null),
              },
              { name: 'cost', label: 'Disposal cost or recovery', type: 'money', prefix: CUR, optional: true, placeholder: '0', hint: 'Collection charges, or proceeds if not already logged as a sale.' },
            ]}
            onSubmit={async (v) => {
              const created = await api.post('/transactions/disposals', v);
              toast('Asset disposed', `${created.asset.code} has left the live register. The record stays available for audit.`);
              setValues({});
              setTick((n) => n + 1);
            }}
          />
        </WriteGuard>

        <div className="ctx">
          <Card title="Write-off impact">
            {!impact ? (
              <div style={{ fontSize: 12.5, color: 'var(--ink-2)' }}>
                Select an asset to see what will be written out of the books.
              </div>
            ) : (
              <>
                <div className="dep-rows">
                  <div className="dep-row"><span className="k">Original cost</span><span className="v">{CUR} {money2(impact.cost)}</span></div>
                  <div className="dep-row"><span className="k">Accumulated depreciation</span><span className="v">{CUR} {money2(impact.accumulated)}</span></div>
                  <div className="dep-row total"><span className="k">Written out at</span><span className="v">{CUR} {money2(impact.nbv)}</span></div>
                </div>

                <div style={{ marginTop: 14 }}>
                  <HintBox tone={impact.outcome === 'LOSS' ? undefined : 'ok'}>
                    {impact.fullyDepreciated
                      ? 'Fully depreciated, so nothing is written out. Any recovery is a clean gain.'
                      : impact.outcome === 'LOSS'
                        ? <>A <b>loss of {CUR} {money(impact.amount)}</b> will need posting, since book value exceeds what is being recovered.</>
                        : impact.outcome === 'GAIN'
                          ? <>A <b>gain of {CUR} {money(impact.amount)}</b> will need posting, since recovery exceeds book value.</>
                          : 'Recovery exactly matches book value, so there is nothing to post either way.'}
                  </HintBox>
                </div>

                <div style={{ marginTop: 12, fontSize: 11.8, color: 'var(--ink-3)' }}>
                  Current status: <StatusPill status={impact.status} />
                </div>
              </>
            )}
          </Card>
        </div>
      </div>

      <div style={{ marginTop: 18 }}>
        <DisposalRegister title="Disposal history" sub="Assets removed from the live register." refreshKey={tick} />
      </div>
    </div>
  );
}