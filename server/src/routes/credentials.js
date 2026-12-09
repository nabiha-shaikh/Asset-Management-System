import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import { requireRole } from '../auth.js';
import { wrap, notFound } from '../lib/errors.js';
import { mayUse } from '../lib/scope.js';
import { decryptCredentials, encryptCredentials } from '../lib/credentialsCrypto.js';
import { parse } from './master.js';

const router = Router();

const emptyCredentials = {
  userName: '',
  laptopPassword: '',
  cmsPassword: '',
  hrmsPassword: '',
  note: '',
};

const credentialsSchema = z.object({
  userName: z.string().max(500).optional(),
  laptopPassword: z.string().max(500),
  cmsPassword: z.string().max(500),
  hrmsPassword: z.string().max(500),
  note: z.string().max(4000),
}).strict();

async function findAuthorizedAsset(req) {
  const asset = await db.asset.findUnique({
    where: { code: req.params.code },
    select: { id: true, businessId: true },
  });
  if (!asset || !mayUse(req, asset.businessId)) throw notFound('Asset');
  return asset;
}

router.get('/:code', requireRole('ADMIN'), wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store, private');
  res.set('Pragma', 'no-cache');
  const asset = await findAuthorizedAsset(req);
  const record = await db.assetCredentials.findUnique({ where: { assetId: asset.id } });

  res.json({ ...emptyCredentials, ...(record ? decryptCredentials(record.encryptedData) : {}) });
}));

router.patch('/:code', requireRole('ADMIN'), wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store, private');
  const asset = await findAuthorizedAsset(req);
  const credentials = parse(credentialsSchema, req.body);
  if (credentials.userName === undefined) {
    const record = await db.assetCredentials.findUnique({ where: { assetId: asset.id } });
    credentials.userName = record ? decryptCredentials(record.encryptedData).userName || '' : '';
  }
  const encryptedData = encryptCredentials(credentials);

  await db.assetCredentials.upsert({
    where: { assetId: asset.id },
    create: { assetId: asset.id, encryptedData },
    update: { encryptedData },
  });

  res.status(204).end();
}));

export default router;
