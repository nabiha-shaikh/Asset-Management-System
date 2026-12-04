import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import { wrap, HttpError } from '../lib/errors.js';
import { sign, verify, requireAuth } from '../auth.js';

const router = Router();

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(1, 'Enter your password.'),
});

router.post('/login', wrap(async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    const fields = {};
    for (const i of parsed.error.issues) fields[i.path.join('.')] = i.message;
    throw new HttpError(400, 'Check the highlighted fields.', fields);
  }

  const user = await db.user.findUnique({ where: { email: parsed.data.email.toLowerCase() } });
  // Same message either way, so the form never reveals which accounts exist.
  const ok = user && user.active && (await verify(parsed.data.password, user.password));
  if (!ok) throw new HttpError(401, 'That email and password combination did not work.');

  res.json({
    token: sign(user),
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
  });
}));

router.get('/me', requireAuth, (req, res) => res.json(req.user));

export default router;
