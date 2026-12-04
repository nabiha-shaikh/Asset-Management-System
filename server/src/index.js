import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import morgan from 'morgan';

import { requireAuth } from './auth.js';
import { HttpError } from './lib/errors.js';

import authRoutes from './routes/auth.js';
import masterRoutes from './routes/master.js';
import userRoutes from './routes/users.js';
import assetRoutes from './routes/assets.js';
import credentialRoutes from './routes/credentials.js';
import equipmentDetailRoutes from './routes/equipmentDetail.js';
import transactionRoutes from './routes/transactions.js';
import reportRoutes from './routes/reports.js';

const app = express();

app.use(cors({ origin: (process.env.CORS_ORIGIN || 'http://localhost:5173').split(','), credentials: true }));
app.use(express.json({ limit: '1mb' }));
if (process.env.NODE_ENV !== 'test') app.use(morgan('dev'));

app.get('/api/health', (req, res) => res.json({ ok: true, time: new Date().toISOString() }));

app.use('/api/auth', authRoutes);
app.use('/api/master', requireAuth, masterRoutes);
app.use('/api/users', requireAuth, userRoutes);
app.use('/api/assets', requireAuth, assetRoutes);
app.use('/api/credentials', requireAuth, credentialRoutes);
app.use('/api/equipment-detail', requireAuth, equipmentDetailRoutes);
app.use('/api/transactions', requireAuth, transactionRoutes);
app.use('/api/reports', requireAuth, reportRoutes);

app.use((req, res) => res.status(404).json({ message: 'That endpoint does not exist.' }));

// Single error shape for the whole API: { message, fields? }. The form engine on
// the client reads `fields` to highlight inputs, and `message` for the toast.
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err instanceof HttpError) {
    return res.status(err.status).json({ message: err.message, fields: err.fields });
  }
  if (err && err.code === 'P2002') {
    return res.status(409).json({ message: 'That record already exists.' });
  }
  if (err && err.code === 'P2003') {
    return res.status(400).json({ message: 'One of the selected records no longer exists.' });
  }
  console.error(err);
  res.status(500).json({ message: 'Something went wrong on our side. Try again.' });
});

const port = Number(process.env.PORT || 4000);
app.listen(port, () => console.log(`Asset Register API listening on http://localhost:${port}`));


export default app;