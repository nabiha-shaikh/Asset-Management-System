import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import { requireRole } from '../auth.js';
import { badRequest, conflict, notFound, wrap } from '../lib/errors.js';
import { decryptCredentials, encryptCredentials } from '../lib/credentialsCrypto.js';

const router = Router();

const SECTION_FIELD_COUNTS = {
  'employee-detail': 8,
  'ringcentral-dialers': 5,
  'company-portals': 3,
  'crm-profiles': 3,
  'hrms-profiles': 3,
  'procurement-profiles': 3,
  'telecommunication-etech': 3,
  'telecommunication-alliance-portal': 3,
  'telecommunication-operations': 3,
  'ex-employees': 11,
};

router.use(requireRole('ADMIN', 'CONTROLLER'));

function getSection(section) {
  if (!Object.prototype.hasOwnProperty.call(SECTION_FIELD_COUNTS, section)) {
    throw badRequest('That Equipment detail section does not exist.');
  }
  return section;
}

function isSensitiveField(name) {
  return /password|passcode|credential|secret|token|(?:api[\s_-]*key)|\bpin\b/i.test(name);
}

async function getSectionFields(section, client = db) {
  const fields = await client.equipmentDetailField.findMany({
    where: { section },
    orderBy: { position: 'asc' },
  });
  if (fields.length) return fields;
  return Array.from({ length: SECTION_FIELD_COUNTS[section] }, (_, position) => ({
    id: `default-${section}-${position + 1}`,
    section,
    name: `Field ${position + 1}`,
    position,
  }));
}

function parseValues(body, fieldCount) {
  const schema = z.object({
    values: z.array(z.string().max(4000)).length(fieldCount),
  }).strict();
  const result = schema.safeParse(body);
  if (!result.success) {
    const fields = {};
    for (const issue of result.error.issues) {
      fields[issue.path.join('.')] = issue.message;
    }
    throw badRequest('Check the Equipment detail fields.', fields);
  }
  return result.data.values;
}

function responseRecord(record, fieldCount) {
  const { values: storedValues } = decryptCredentials(record.encryptedData);
  const values = [...storedValues, ...Array(Math.max(0, fieldCount - storedValues.length)).fill('')]
    .slice(0, fieldCount);
  return { id: record.id, values, createdAt: record.createdAt, updatedAt: record.updatedAt };
}

function metadataRecord(record) {
  return { id: record.id, createdAt: record.createdAt, updatedAt: record.updatedAt };
}

function listRecord(record, fields) {
  const { values } = decryptCredentials(record.encryptedData);
  return {
    ...metadataRecord(record),
    values: fields.map((_, index) => values[index] || ''),
    hasValues: fields.map((_, index) => Boolean(values[index])),
  };
}

router.get('/sections/:section/fields', wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store, private');
  const section = getSection(req.params.section);
  const fields = await getSectionFields(section);
  res.json(fields.map((field) => ({ ...field, sensitive: isSensitiveField(field.name) })));
}));

router.post('/sections/:section/fields', requireRole('ADMIN'), wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store, private');
  const section = getSection(req.params.section);
  const schema = z.object({ name: z.string().trim().min(1).max(80) }).strict();
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    const fields = {};
    for (const issue of parsed.error.issues) fields[issue.path.join('.')] = issue.message;
    throw badRequest('Enter a field name up to 80 characters.', fields);
  }

  const created = await db.$transaction(async (tx) => {
    let fields = await tx.equipmentDetailField.findMany({
      where: { section },
      orderBy: { position: 'asc' },
    });
    if (!fields.length) {
      await tx.equipmentDetailField.createMany({
        data: Array.from({ length: SECTION_FIELD_COUNTS[section] }, (_, position) => ({
          section,
          name: `Field ${position + 1}`,
          position,
        })),
      });
      fields = await tx.equipmentDetailField.findMany({
        where: { section },
        orderBy: { position: 'asc' },
      });
    }

    if (fields.some((field) => field.name.toLowerCase() === parsed.data.name.toLowerCase())) {
      throw conflict('A field with that name already exists in this section.', { name: 'Already in use.' });
    }

    return tx.equipmentDetailField.create({
      data: { section, name: parsed.data.name, position: fields.length },
    });
  });
  res.status(201).json(created);
}));

// Rename a field. Default sections start as "Field 1..N" with no rows in the
// table, so those are written out first and then the one at :position renamed.
router.patch('/sections/:section/fields/:position', requireRole('ADMIN'), wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store, private');
  const section = getSection(req.params.section);
  const position = Number(req.params.position);
  const schema = z.object({ name: z.string().trim().min(1).max(80) }).strict();
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || !Number.isInteger(position) || position < 0) {
    throw badRequest('Enter a field name up to 80 characters.', { name: 'Enter a field name up to 80 characters.' });
  }

  const updated = await db.$transaction(async (tx) => {
    let fields = await tx.equipmentDetailField.findMany({ where: { section }, orderBy: { position: 'asc' } });
    if (!fields.length) {
      await tx.equipmentDetailField.createMany({
        data: Array.from({ length: SECTION_FIELD_COUNTS[section] }, (_, p) => ({ section, name: `Field ${p + 1}`, position: p })),
      });
      fields = await tx.equipmentDetailField.findMany({ where: { section }, orderBy: { position: 'asc' } });
    }
    const target = fields.find((f) => f.position === position);
    if (!target) throw notFound('Field');
    const clash = fields.find((f) => f.id !== target.id && f.name.toLowerCase() === parsed.data.name.toLowerCase());
    if (clash) throw conflict('A field with that name already exists in this section.', { name: 'Already in use.' });
    return tx.equipmentDetailField.update({ where: { id: target.id }, data: { name: parsed.data.name } });
  });
  res.json(updated);
}));

// Delete a field. Its value is removed from every record and the fields after
// it move up one place, so record values stay lined up with the field names.
router.delete('/sections/:section/fields/:position', requireRole('ADMIN'), wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store, private');
  const section = getSection(req.params.section);
  const position = Number(req.params.position);
  if (!Number.isInteger(position) || position < 0) throw badRequest('Pick a field to delete.');

  await db.$transaction(async (tx) => {
    const fields = await tx.equipmentDetailField.findMany({ where: { section }, orderBy: { position: 'asc' } });
    const target = fields.find((f) => f.position === position);
    if (!target) throw notFound('Field');
    if (fields.length <= 1) throw badRequest('A section needs at least one field.');

    const records = await tx.equipmentDetailRecord.findMany({ where: { section } });
    for (const record of records) {
      const blob = decryptCredentials(record.encryptedData);
      const values = blob.values || [];
      if (values.length > position) {
        values.splice(position, 1);
        await tx.equipmentDetailRecord.update({
          where: { id: record.id },
          data: { encryptedData: encryptCredentials({ ...blob, values }) },
        });
      }
    }

    await tx.equipmentDetailField.delete({ where: { id: target.id } });
    // Shift later fields up. Go through a temporary negative position first so
    // the unique (section, position) index never sees two fields in one place.
    const later = fields.filter((f) => f.position > position);
    for (const f of later) await tx.equipmentDetailField.update({ where: { id: f.id }, data: { position: -f.position } });
    for (const f of later) await tx.equipmentDetailField.update({ where: { id: f.id }, data: { position: f.position - 1 } });
  });
  res.status(204).end();
}));

/* ------------------------------------------------------------------------ */
/* Ex-Employees: move a leaver's record in, and hand it to a new employee.   */
/* ------------------------------------------------------------------------ */

const EX_SECTION = 'ex-employees';
const MOVED_FROM = 'Moved From';
const SECTION_LABELS = {
  'employee-detail': 'Employee detail',
  'ringcentral-dialers': 'RingCentral Dialers',
  'company-portals': 'Company Portals',
  'crm-profiles': 'CRM Profiles',
  'hrms-profiles': 'HRMS Profiles',
  'procurement-profiles': 'Procurement Profiles',
  'telecommunication-etech': 'Etech',
  'telecommunication-alliance-portal': 'Alliance portal',
  'telecommunication-operations': 'Telecom Operations',
  'ex-employees': 'Ex-Employees',
};

const norm = (name) => String(name || '').trim().toLowerCase();

// Field names that mean the same thing as an Ex-Employees column.
const ALIASES = {
  '*': { 'user name': 'name', 'contact email': 'email' },
  'employee-detail': {
    'laptop name': 'user name',
    'laptop password': 'user password',
    'user name': 'user name',
    'user password': 'user password',
  },
  'ringcentral-dialers': {
    'dialer account': 'ringcentral',
    password: 'ringcentral password',
    'users deployed': 'name',
  },
};
const exNameFor = (section, fieldName) =>
  ALIASES[section]?.[norm(fieldName)] ?? ALIASES['*'][norm(fieldName)] ?? norm(fieldName);
const originFieldName = (section, fieldName) => {
  const name = norm(fieldName);
  if (section === 'employee-detail') {
    if (name === 'laptop name') return 'user name';
    if (name === 'laptop password') return 'user password';
  }
  return name;
};

/** Real field rows for a section, writing out the "Field 1..N" defaults if needed. */
async function materializeFields(tx, section) {
  let fields = await tx.equipmentDetailField.findMany({ where: { section }, orderBy: { position: 'asc' } });
  if (!fields.length) {
    await tx.equipmentDetailField.createMany({
      data: Array.from({ length: SECTION_FIELD_COUNTS[section] }, (_, p) => ({ section, name: `Field ${p + 1}`, position: p })),
    });
    fields = await tx.equipmentDetailField.findMany({ where: { section }, orderBy: { position: 'asc' } });
  }
  return fields;
}

/** Index of the field called `name` in Ex-Employees, adding the field if it is missing. */
async function exFieldIndex(tx, exFields, name) {
  const i = exFields.findIndex((f) => norm(f.name) === norm(name));
  if (i >= 0) return i;
  const created = await tx.equipmentDetailField.create({
    data: { section: EX_SECTION, name, position: exFields.length },
  });
  exFields.push(created);
  return exFields.length - 1;
}

// Move one record (with every value, passwords included) into Ex-Employees.
router.post('/:section/:id/move-to-ex-employees', wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store, private');
  const section = getSection(req.params.section);
  if (section === EX_SECTION) throw badRequest('This record is already in Ex-Employees.');

  const moved = await db.$transaction(async (tx) => {
    const record = await tx.equipmentDetailRecord.findFirst({ where: { id: req.params.id, section } });
    if (!record) throw notFound('Equipment detail record');

    const srcFields = await getSectionFields(section, tx);
    const srcValues = decryptCredentials(record.encryptedData).values || [];
    const exFields = await materializeFields(tx, EX_SECTION);
    const slots = []; // [index, value]

    for (let i = 0; i < srcFields.length; i++) {
      const value = String(srcValues[i] ?? '').trim();
      if (!value) continue;
      const alias = exNameFor(section, srcFields[i].name);
      const existing = exFields.findIndex((f) => norm(f.name) === alias);
      const index = existing >= 0 ? existing : await exFieldIndex(tx, exFields, srcFields[i].name);
      slots.push([index, value]);
    }
    slots.push([await exFieldIndex(tx, exFields, MOVED_FROM), SECTION_LABELS[section] || section]);

    const values = Array(exFields.length).fill('');
    for (const [index, value] of slots) {
      values[index] = values[index] ? `${values[index]} / ${value}` : value;
    }

    const created = await tx.equipmentDetailRecord.create({
      data: {
        section: EX_SECTION,
        // "origin" keeps the record exactly as it was, so it can be handed back
        // to the same section later without losing anything.
        encryptedData: encryptCredentials({
          values,
          origin: { section, fields: srcFields.map((f) => f.name), values: srcValues },
        }),
      },
    });
    await tx.equipmentDetailRecord.delete({ where: { id: record.id } });
    return created;
  });
  res.status(201).json(metadataRecord(moved));
}));

/** Values for `target` section, filled from an Ex-Employees record. */
async function assignPreview(exRecord, target) {
  const blob = decryptCredentials(exRecord.encryptedData);
  const targetFields = await getSectionFields(target);
  const exFields = await getSectionFields(EX_SECTION);
  const origin = blob.origin && blob.origin.section === target ? blob.origin : null;

  const values = targetFields.map((field) => {
    if (origin) {
      const targetName = originFieldName(target, field.name);
      const i = origin.fields.findIndex((name) => originFieldName(target, name) === targetName);
      if (i >= 0) return String(origin.values[i] ?? '');
    }
    const want = exNameFor(target, field.name);
    const i = exFields.findIndex((f) => norm(f.name) === want);
    return i >= 0 ? String(blob.values?.[i] ?? '') : '';
  });

  // The field that holds the person's name gets the new employee instead.
  const nameIndex = targetFields.findIndex((f) => exNameFor(target, f.name) === 'name');
  if (nameIndex >= 0) values[nameIndex] = '';

  return {
    section: target,
    defaultSection: blob.origin?.section || 'employee-detail',
    fields: targetFields.map((f) => ({ name: f.name, sensitive: isSensitiveField(f.name) })),
    values,
    nameIndex,
  };
}

router.get(`/${EX_SECTION}/:id/assign-preview`, wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store, private');
  res.set('Pragma', 'no-cache');
  const record = await db.equipmentDetailRecord.findFirst({ where: { id: req.params.id, section: EX_SECTION } });
  if (!record) throw notFound('Ex-Employee record');
  const blob = decryptCredentials(record.encryptedData);
  const target = getSection(String(req.query.section || blob.origin?.section || 'employee-detail'));
  if (target === EX_SECTION) throw badRequest('Pick a section other than Ex-Employees.');
  res.json(await assignPreview(record, target));
}));

// Give an Ex-Employees record (its emails and accounts) to a new employee:
// it is saved in the chosen section and taken out of Ex-Employees.
router.post(`/${EX_SECTION}/:id/assign`, wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store, private');
  const schema = z.object({ section: z.string(), values: z.array(z.string().max(4000)) }).strict();
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) throw badRequest('Check the assignment details.');
  const target = getSection(parsed.data.section);
  if (target === EX_SECTION) throw badRequest('Pick a section other than Ex-Employees.');

  const fields = await getSectionFields(target);
  const values = parseValues({ values: parsed.data.values }, fields.length);

  const created = await db.$transaction(async (tx) => {
    const record = await tx.equipmentDetailRecord.findFirst({ where: { id: req.params.id, section: EX_SECTION } });
    if (!record) throw notFound('Ex-Employee record');
    const made = await tx.equipmentDetailRecord.create({
      data: { section: target, encryptedData: encryptCredentials({ values }) },
    });
    await tx.equipmentDetailRecord.delete({ where: { id: record.id } });
    return made;
  });
  res.status(201).json({ ...metadataRecord(created), section: target });
}));

router.get('/:section', wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store, private');
  res.set('Pragma', 'no-cache');
  const section = getSection(req.params.section);
  const fields = await getSectionFields(section);
  const records = await db.equipmentDetailRecord.findMany({
    where: { section },
    orderBy: { createdAt: 'asc' },
    select: { id: true, encryptedData: true, createdAt: true, updatedAt: true },
  });
  res.json(records.map((record) => listRecord(record, fields)));
}));

router.get('/:section/:id', wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store, private');
  res.set('Pragma', 'no-cache');
  const section = getSection(req.params.section);
  const fields = await getSectionFields(section);
  const record = await db.equipmentDetailRecord.findFirst({
    where: { id: req.params.id, section },
  });
  if (!record) throw notFound('Equipment detail record');
  res.json(responseRecord(record, fields.length));
}));

router.post('/:section', wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store, private');
  const section = getSection(req.params.section);
  const fields = await getSectionFields(section);
  const values = parseValues(req.body, fields.length);
  const record = await db.equipmentDetailRecord.create({
    data: { section, encryptedData: encryptCredentials({ values }) },
  });
  res.status(201).json(metadataRecord(record));
}));

router.patch('/:section/:id', wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store, private');
  const section = getSection(req.params.section);
  const fields = await getSectionFields(section);
  const values = parseValues(req.body, fields.length);
  const existing = await db.equipmentDetailRecord.findFirst({
    where: { id: req.params.id, section },
  });
  if (!existing) throw notFound('Equipment detail record');

  // Keep anything else stored with the record (e.g. the original copy kept on
  // Ex-Employee records), only the visible values change.
  const blob = decryptCredentials(existing.encryptedData);
  const record = await db.equipmentDetailRecord.update({
    where: { id: existing.id },
    data: { encryptedData: encryptCredentials({ ...blob, values }) },
  });
  res.json(metadataRecord(record));
}));

router.delete('/:section/:id', wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store, private');
  const section = getSection(req.params.section);
  const existing = await db.equipmentDetailRecord.findFirst({
    where: { id: req.params.id, section },
    select: { id: true },
  });
  if (!existing) throw notFound('Equipment detail record');
  await db.equipmentDetailRecord.delete({ where: { id: existing.id } });
  res.status(204).end();
}));

export default router;
