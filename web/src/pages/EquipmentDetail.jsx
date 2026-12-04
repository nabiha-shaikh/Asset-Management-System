import { createPortal } from 'react-dom';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { Card, ErrorState, Icon, Loading, PageHead, useToast } from '../components/ui.jsx';
import { useAuth } from '../components/Shell.jsx';
import { EQUIPMENT_SECTIONS } from '../lib/equipmentSections.js';

export default function EquipmentDetailPage() {
  const { section: sectionKey } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const section = EQUIPMENT_SECTIONS.find((item) => item.key === sectionKey);
  const canAccess = user?.role === 'ADMIN' || user?.role === 'CONTROLLER';
  const [records, setRecords] = useState([]);
  const [fields, setFields] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(null);
  const [values, setValues] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [formLoading, setFormLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const editRequest = useRef(0);
  const navigate = useNavigate();
  const isEx = sectionKey === 'ex-employees';
  const nameFieldIndex = fields.findIndex((field) => isNameField(field.name));
  const visibleRecords = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return records;
    return records.filter((record) => fields.some((field, index) => (
      !field.sensitive && String(record.values[index] || '').toLowerCase().includes(query)
    )));
  }, [records, fields, search]);
  // Assign an Ex-Employees record to a new employee.
  const [assign, setAssign] = useState(null); // { record, section, fields, values, nameIndex }
  const [assignLoading, setAssignLoading] = useState(false);
  const [assignBusy, setAssignBusy] = useState(false);
  const [movingId, setMovingId] = useState(null);
  const assignRequest = useRef(0);

  const load = useCallback(async () => {
    if (!section) return;
    setLoading(true);
    setError(null);
    try {
      const [loadedFields, loadedRecords] = await Promise.all([
        api.get(`/equipment-detail/sections/${section.key}/fields`),
        api.get(`/equipment-detail/${section.key}`),
      ]);
      setFields(loadedFields);
      setRecords(loadedRecords);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [section]);

  useEffect(() => {
    setRecords([]);
    setFields([]);
    setSearch('');
    setModalOpen(false);
    setEditing(null);
    setValues([]);
    load();
    return () => { editRequest.current += 1; };
  }, [load]);

  if (!canAccess) return <Navigate to="/" replace />;
  if (!section) return <Navigate to="/equipment/employee-detail" replace />;

  function startNew() {
    editRequest.current += 1;
    setEditing(null);
    setValues(Array(fields.length).fill(''));
    setFormLoading(false);
    setModalOpen(true);
  }

  async function startEdit(record) {
    const requestId = ++editRequest.current;
    setEditing(record);
    setValues([]);
    setFormLoading(true);
    setModalOpen(true);
    try {
      const saved = await api.get(`/equipment-detail/${section.key}/${encodeURIComponent(record.id)}`);
      if (editRequest.current === requestId) setValues(saved.values);
    } catch (err) {
      if (editRequest.current === requestId) {
        toast('Could not load record', err.message, true);
        closeForm();
      }
    } finally {
      if (editRequest.current === requestId) setFormLoading(false);
    }
  }

  function closeForm() {
    editRequest.current += 1;
    setModalOpen(false);
    setEditing(null);
    setValues([]);
    setFormLoading(false);
  }

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const path = `/equipment-detail/${section.key}`;
      if (editing) {
        await api.patch(`${path}/${encodeURIComponent(editing.id)}`, { values });
        toast('Record updated', 'The record was saved encrypted.');
      } else {
        await api.post(path, { values });
        toast('Record added', 'The record was saved encrypted.');
      }
      closeForm();
      await load();
    } catch (err) {
      toast('Could not save record', err.message, true);
    } finally {
      setBusy(false);
    }
  }

  async function moveToEx(record) {
    if (!window.confirm('Move this record to Ex-Employees? It will be removed from this page.')) return;
    setMovingId(record.id);
    try {
      await api.post(`/equipment-detail/${section.key}/${encodeURIComponent(record.id)}/move-to-ex-employees`, {});
      toast('Moved to Ex-Employees', 'The whole record is now on the Ex-Employees page.');
      await load();
    } catch (err) {
      toast('Could not move record', err.message, true);
    } finally {
      setMovingId(null);
    }
  }

  async function loadAssign(record, targetKey) {
    const requestId = ++assignRequest.current;
    setAssignLoading(true);
    try {
      const query = targetKey ? `?section=${encodeURIComponent(targetKey)}` : '';
      const preview = await api.get(`/equipment-detail/ex-employees/${encodeURIComponent(record.id)}/assign-preview${query}`);
      if (assignRequest.current === requestId) setAssign({ record, ...preview });
    } catch (err) {
      if (assignRequest.current === requestId) {
        toast('Could not open the record', err.message, true);
        setAssign(null);
      }
    } finally {
      if (assignRequest.current === requestId) setAssignLoading(false);
    }
  }

  function startAssign(record) {
    setAssign({ record, section: '', fields: [], values: [], nameIndex: -1 });
    loadAssign(record, '');
  }

  function closeAssign() {
    assignRequest.current += 1;
    setAssign(null);
    setAssignLoading(false);
  }

  async function saveAssign(e) {
    e.preventDefault();
    if (!assign) return;
    setAssignBusy(true);
    try {
      await api.post(`/equipment-detail/ex-employees/${encodeURIComponent(assign.record.id)}/assign`, {
        section: assign.section,
        values: assign.values,
      });
      const target = EQUIPMENT_SECTIONS.find((item) => item.key === assign.section);
      toast('Assigned to new employee', `The record was moved to ${target?.label || 'its section'}.`);
      closeAssign();
      if (target) navigate(target.path);
      else await load();
    } catch (err) {
      toast('Could not assign the record', err.message, true);
    } finally {
      setAssignBusy(false);
    }
  }

  async function remove(record) {
    if (!window.confirm('Delete this Equipment detail record?')) return;
    try {
      await api.del(`/equipment-detail/${section.key}/${encodeURIComponent(record.id)}`);
      toast('Record deleted', 'The encrypted record was removed.');
      await load();
    } catch (err) {
      toast('Could not delete record', err.message, true);
    }
  }

  return (
    <div>
      <PageHead
        eyebrow={`Equipment detail · ${section.group || 'Directory'}`}
        title={section.label}
        description={`${fields.length} fields in this section. Add more fields from Settings when needed.`}
      >
        <button className="btn btn-primary" type="button" onClick={startNew} disabled={loading || fields.length === 0}>
          <Icon.plus /> Add record
        </button>
      </PageHead>

      <Card
        title={`${section.label} records`}
        sub={`${fields.length} fields. Values are encrypted in storage and not included in exports.`}
        right={(
          <input
            id="equipmentRecordsSearch"
            className="tsearch"
            type="search"
            autoComplete="off"
            aria-label={`Search ${section.label} records`}
            placeholder="Search users"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        )}
      >
        {loading ? (
          <Loading label="Loading records" />
        ) : error ? (
          <ErrorState error={error} onRetry={load} />
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th className="equipment-record-col">Record</th>
                  {nameFieldIndex >= 0 && (
                    <th className="equipment-name-col">{fields[nameFieldIndex].name}</th>
                  )}
                  {fields.map((field, index) => index !== nameFieldIndex && (
                    <th key={field.id}>{field.name}</th>
                  ))}
                  <th>Last updated</th>
                  <th className="no-sort">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleRecords.length ? visibleRecords.map((record, index) => (
                  <tr key={record.id}>
                    <td className="equipment-record-col">Record {String(records.indexOf(record) + 1).padStart(3, '0')}</td>
                    {nameFieldIndex >= 0 && (
                      <td className="equipment-name-col">{record.values[nameFieldIndex] || '—'}</td>
                    )}
                    {fields.map((field, fieldIndex) => fieldIndex !== nameFieldIndex && (
                      <td key={field.id}>
                        {record.values[fieldIndex] || '—'}
                      </td>
                    ))}
                    <td>{new Date(record.updatedAt).toLocaleString()}</td>
                    <td className="act">
                      <button className="btn btn-sm" type="button" onClick={() => startEdit(record)}>View / edit</button>
                      {isEx ? (
                        <button className="btn btn-sm btn-primary" type="button" onClick={() => startAssign(record)}>
                          Assign to new employee
                        </button>
                      ) : (
                        <button className="btn btn-sm" type="button" onClick={() => moveToEx(record)} disabled={movingId === record.id}>
                          {movingId === record.id ? 'Moving…' : 'Move to Ex-Employee'}
                        </button>
                      )}
                      <button className="btn btn-sm" type="button" onClick={() => remove(record)}>Delete</button>
                    </td>
                  </tr>
                )) : (
                  <tr>
                    <td colSpan={fields.length + 3} style={{ textAlign: 'center', color: 'var(--ink-3)' }}>
                      {records.length
                        ? 'No records match your search.'
                        : 'No records yet. Add a record to start filling these fields.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {modalOpen && createPortal(
        <div className="modal-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy && !formLoading) closeForm(); }}>
          <div className="modal" role="dialog" aria-modal="true" aria-label={`${editing ? 'Edit' : 'Add'} ${section.label} record`}>
            <div className="modal-head">
              <div>
                <div className="eyebrow">{section.label}</div>
                <h3>{editing ? 'View / edit record' : 'Add record'}</h3>
                <div className="sub">Encrypted in storage; ADMIN and CONTROLLER access only.</div>
              </div>
              <button className="icon-btn" type="button" onClick={closeForm} aria-label="Close" disabled={busy || formLoading}>
                <Icon.x />
              </button>
            </div>
            <div className="modal-body">
              {formLoading ? (
                <Loading label="Loading encrypted fields" />
              ) : (
                <form onSubmit={save}>
                  {values.map((value, index) => (
                    <div className="field" key={index} style={{ marginBottom: 12 }}>
                      <label htmlFor={`equipment-field-${index}`}>{fields[index]?.name || `Field ${index + 1}`}</label>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <input
                          id={`equipment-field-${index}`}
                          className="ctrl"
                          type="text"
                          autoComplete={fields[index]?.sensitive ? 'new-password' : 'off'}
                          maxLength={4000}
                          value={value}
                          placeholder={fields[index]?.sensitive && !value ? 'Empty' : ''}
                          onChange={(e) => setValues((current) => current.map((item, i) => i === index ? e.target.value : item))}
                        />
                      </div>
                    </div>
                  ))}
                  <div className="right">
                    <button className="btn btn-primary" type="submit" disabled={busy}>
                      {busy ? 'Saving…' : 'Save encrypted record'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {assign && createPortal(
        <div className="modal-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget && !assignBusy) closeAssign(); }}>
          <div className="modal" role="dialog" aria-modal="true" aria-label="Assign to new employee">
            <div className="modal-head">
              <div>
                <div className="eyebrow">Ex-Employees · Assign</div>
                <h3>Assign to new employee</h3>
                <div className="sub">
                  The emails and accounts below move to the chosen page under the new employee's name,
                  and leave Ex-Employees. Change any password here if it should be reset.
                </div>
              </div>
              <button className="icon-btn" type="button" onClick={closeAssign} aria-label="Close" disabled={assignBusy}>
                <Icon.x />
              </button>
            </div>
            <div className="modal-body">
              <form onSubmit={saveAssign}>
                <div className="field" style={{ marginBottom: 14 }}>
                  <label htmlFor="assign-section">Move to page</label>
                  <select
                    id="assign-section"
                    className="ctrl"
                    value={assign.section}
                    disabled={assignLoading || assignBusy}
                    onChange={(e) => loadAssign(assign.record, e.target.value)}
                  >
                    {!assign.section && <option value="">Loading…</option>}
                    {EQUIPMENT_SECTIONS.filter((item) => item.key !== 'ex-employees').map((item) => (
                      <option key={item.key} value={item.key}>
                        {item.group ? `${item.group} · ` : ''}{item.label}
                        {item.key === assign.defaultSection ? ' (where it came from)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                {assignLoading ? (
                  <Loading label="Loading encrypted fields" />
                ) : (
                  <>
                    {assign.values.map((value, index) => {
                      const field = assign.fields[index] || {};
                      const isName = index === assign.nameIndex;
                      return (
                        <div className="field" key={`${assign.section}-${index}`} style={{ marginBottom: 12 }}>
                          <label htmlFor={`assign-field-${index}`}>
                            {isName ? `${field.name} (new employee)` : field.name}
                          </label>
                          <input
                            id={`assign-field-${index}`}
                            className="ctrl"
                            type="text"
                            maxLength={4000}
                            required={isName}
                            autoFocus={isName}
                            autoComplete={field.sensitive ? 'new-password' : 'off'}
                            placeholder={isName ? "New employee's name" : (field.sensitive && !value ? 'Empty' : '')}
                            value={value}
                            onChange={(e) => setAssign((cur) => ({
                              ...cur,
                              values: cur.values.map((item, i) => (i === index ? e.target.value : item)),
                            }))}
                          />
                        </div>
                      );
                    })}
                    <div className="right">
                      <button className="btn btn-primary" type="submit" disabled={assignBusy || !assign.section}>
                        {assignBusy ? 'Assigning…' : 'Assign and move'}
                      </button>
                    </div>
                  </>
                )}
              </form>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

function isNameField(name) {
  const normalized = String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return ['name', 'user name', 'employee name', 'full name', 'users deployed'].includes(normalized);
}
