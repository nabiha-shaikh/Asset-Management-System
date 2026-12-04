import { createPortal } from 'react-dom';
import { useCallback, useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { Card, Icon, PageHead, useToast } from '../components/ui.jsx';
import { useAuth } from '../components/Shell.jsx';
import { EQUIPMENT_SECTIONS } from '../lib/equipmentSections.js';

const MAIN_SECTIONS = EQUIPMENT_SECTIONS.filter((section) => !section.group);
const TELECOMMUNICATION_SECTIONS = EQUIPMENT_SECTIONS.filter((section) => section.group);

export default function EquipmentDetailSettings() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [telecommunicationOpen, setTelecommunicationOpen] = useState(false);
  const [selectedSection, setSelectedSection] = useState(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Manage fields: pick a section, see its fields, delete one.
  const [manageKey, setManageKey] = useState(EQUIPMENT_SECTIONS[0]?.key || '');
  const [manageFields, setManageFields] = useState([]);
  const [filled, setFilled] = useState([]);
  const [manageLoading, setManageLoading] = useState(false);
  const [confirmField, setConfirmField] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const manageSection = EQUIPMENT_SECTIONS.find((section) => section.key === manageKey);

  const loadManage = useCallback(async () => {
    if (!manageKey) return;
    setManageLoading(true);
    try {
      const [fields, records] = await Promise.all([
        api.get(`/equipment-detail/sections/${manageKey}/fields`),
        api.get(`/equipment-detail/${manageKey}`),
      ]);
      setManageFields(fields);
      setFilled(fields.map((_, i) => records.filter((r) => r.hasValues?.[i]).length));
    } catch (err) {
      toast('Could not load fields', err.message || 'Try again.', true);
    } finally {
      setManageLoading(false);
    }
  }, [manageKey, toast]);

  useEffect(() => { loadManage(); }, [loadManage]);

  async function deleteField() {
    if (!confirmField) return;
    setDeleting(true);
    try {
      await api.del(`/equipment-detail/sections/${manageKey}/fields/${confirmField.position}`);
      toast('Field deleted', `${confirmField.name} was removed from ${manageSection?.label}.`);
      setConfirmField(null);
      await loadManage();
    } catch (err) {
      toast('Could not delete the field', err.message || 'Try again.', true);
    } finally {
      setDeleting(false);
    }
  }

  if (user?.role !== 'ADMIN') return <Navigate to="/equipment/employee-detail" replace />;

  function closeForm() {
    setOpen(false);
    setPickerOpen(false);
    setTelecommunicationOpen(false);
    setSelectedSection(null);
    setName('');
    setError('');
  }

  async function addField(e) {
    e.preventDefault();
    if (!selectedSection) {
      setError('Select the section where this field should appear.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      await api.post(`/equipment-detail/sections/${selectedSection.key}/fields`, { name: name.trim() });
      toast('Field added', `${name.trim()} was added to ${selectedSection.label}.`);
      const path = selectedSection.path;
      closeForm();
      navigate(path);
    } catch (err) {
      setError(err.fields?.name || err.message || 'Could not add the field.');
    } finally {
      setBusy(false);
    }
  }

  function sectionOption(section, nested = false) {
    const selected = selectedSection?.key === section.key;
    return (
      <button
        key={section.key}
        className="sr-item"
        type="button"
        onClick={() => { setSelectedSection(section); setPickerOpen(false); }}
        style={{
          width: '100%',
          border: 0,
          textAlign: 'left',
          color: 'inherit',
          cursor: 'pointer',
          paddingLeft: nested ? 28 : undefined,
          background: selected ? 'var(--surface-2)' : 'transparent',
        }}
      >
        <div><div className="t">{section.label}</div></div>
      </button>
    );
  }

  return (
    <div>
      <PageHead
        eyebrow="Equipment detail · Settings"
        title="Settings"
        description="Add a field to one of the Equipment detail sections."
      />
      <Card
        title="Fields"
        sub="New fields are appended to the selected section and will appear on its records."
        right={<button className="btn btn-primary" type="button" onClick={() => setOpen(true)}><Icon.plus /> Add new field</button>}
      >
        <p style={{ margin: 0, color: 'var(--ink-3)', fontSize: 12 }}>
          Field names are shared with everyone who has access to Equipment detail.
        </p>
      </Card>

      <Card
        title="Manage fields"
        sub="Pick a section to see its fields. Deleting a field also removes its value from every record in that section."
      >
        <div className="field" style={{ maxWidth: 320, marginBottom: 14 }}>
          <label htmlFor="equipment-manage-section">Section / page</label>
          <select
            id="equipment-manage-section"
            className="ctrl"
            value={manageKey}
            onChange={(e) => setManageKey(e.target.value)}
          >
            {MAIN_SECTIONS.map((section) => <option key={section.key} value={section.key}>{section.label}</option>)}
            <optgroup label="Telcommunication">
              {TELECOMMUNICATION_SECTIONS.map((section) => <option key={section.key} value={section.key}>{section.label}</option>)}
            </optgroup>
          </select>
        </div>

        {manageLoading ? (
          <p style={{ margin: 0, color: 'var(--ink-3)', fontSize: 12 }}>Loading fields…</p>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th style={{ width: 48 }}>#</th>
                  <th>Field name</th>
                  <th>Records with a value</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {manageFields.map((field, i) => (
                  <tr key={field.id}>
                    <td>{i + 1}</td>
                    <td>{field.name}</td>
                    <td>{filled[i] ?? 0}</td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        className="btn btn-sm btn-danger"
                        type="button"
                        onClick={() => setConfirmField(field)}
                        disabled={manageFields.length <= 1}
                        title={manageFields.length <= 1 ? 'A section needs at least one field.' : `Delete ${field.name}`}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {confirmField && createPortal(
        <div className="modal-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget && !deleting) setConfirmField(null); }}>
          <div className="modal" role="dialog" aria-modal="true" aria-label="Delete field">
            <div className="modal-head">
              <div>
                <div className="eyebrow">{manageSection?.label} · Delete field</div>
                <h3>Delete "{confirmField.name}"?</h3>
                <div className="sub">
                  {(filled[manageFields.findIndex((f) => f.id === confirmField.id)] || 0) > 0
                    ? `${filled[manageFields.findIndex((f) => f.id === confirmField.id)]} records have a value in this field. Those values will be deleted too and cannot be recovered.`
                    : 'No record has a value in this field, so no data will be lost.'}
                </div>
              </div>
              <button className="icon-btn" type="button" onClick={() => setConfirmField(null)} aria-label="Close" disabled={deleting}>
                <Icon.x />
              </button>
            </div>
            <div className="modal-body">
              <div className="right" style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button className="btn" type="button" onClick={() => setConfirmField(null)} disabled={deleting}>Cancel</button>
                <button className="btn btn-danger" type="button" onClick={deleteField} disabled={deleting}>
                  {deleting ? 'Deleting…' : 'Delete field'}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {open && createPortal(
        <div className="modal-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) closeForm(); }}>
          <div className="modal" role="dialog" aria-modal="true" aria-label="Add new Equipment detail field" style={{ overflow: 'visible' }}>
            <div className="modal-head">
              <div>
                <div className="eyebrow">Equipment detail · Settings</div>
                <h3>Add new field</h3>
                <div className="sub">Choose a section, then enter the field name.</div>
              </div>
              <button className="icon-btn" type="button" onClick={closeForm} aria-label="Close" disabled={busy}>
                <Icon.x />
              </button>
            </div>
            <div className="modal-body">
              <form onSubmit={addField}>
                <div className="field" style={{ marginBottom: 14 }}>
                  <label htmlFor="equipment-section-picker">Section / page</label>
                  <div style={{ position: 'relative' }}>
                    <button
                      id="equipment-section-picker"
                      className="ctrl"
                      type="button"
                      aria-expanded={pickerOpen}
                      onClick={() => setPickerOpen((value) => !value)}
                      style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', textAlign: 'left' }}
                    >
                      <span>
                        {selectedSection
                          ? `${selectedSection.group ? `${selectedSection.group} · ` : ''}${selectedSection.label}`
                          : 'Choose a section'}
                      </span>
                      <Icon.chev style={{ transform: pickerOpen ? 'rotate(90deg)' : 'rotate(0deg)' }} />
                    </button>
                    {pickerOpen && (
                      <div className="sr-results" style={{ left: 0, right: 0, top: 'calc(100% + 4px)', width: '100%', maxHeight: 'none', overflow: 'visible', zIndex: 110 }}>
                        {MAIN_SECTIONS.map((section) => sectionOption(section))}
                        <button
                          className="sr-item"
                          type="button"
                          aria-expanded={telecommunicationOpen}
                          onClick={() => setTelecommunicationOpen((value) => !value)}
                          style={{ width: '100%', border: 0, color: 'inherit', cursor: 'pointer', textAlign: 'left' }}
                        >
                          <div><div className="t">Telcommunication</div></div>
                          <Icon.chev style={{ transform: telecommunicationOpen ? 'rotate(90deg)' : 'rotate(0deg)' }} />
                        </button>
                        {telecommunicationOpen && TELECOMMUNICATION_SECTIONS.map((section) => sectionOption(section, true))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="field" style={{ marginBottom: 14 }}>
                  <label htmlFor="equipment-field-name">Field name</label>
                  <input
                    id="equipment-field-name"
                    className="ctrl"
                    type="text"
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    onFocus={() => setPickerOpen(false)}
                    autoComplete="off"
                    required
                  />
                </div>

                {error && <p className="msg" role="alert">{error}</p>}

                <div className="right">
                  <button className="btn btn-primary" type="submit" disabled={busy || !selectedSection || !name.trim()}>
                    {busy ? 'Adding…' : 'Add field'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
