import { randomInt } from 'node:crypto';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { db } from '../db.js';
import { wrap, HttpError } from '../lib/errors.js';
import { hash, sign, verify, requireAuth } from '../auth.js';
import { sendLoginCode } from '../lib/mailer.js';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many attempts. Please wait 15 minutes and try again.' },
});

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(1, 'Enter your password.'),
});

const codeSchema = z.object({
  challengeId: z.string().uuid(),
  code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code from your email.'),
});

router.post('/login', authLimiter, wrap(async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);

  if (!parsed.success) {
    const fields = {};
    for (const issue of parsed.error.issues) {
      fields[issue.path.join('.')] = issue.message;
    }
    throw new HttpError(400, 'Check the highlighted fields.', fields);
  }

  const user = await db.user.findUnique({
    where: { email: parsed.data.email.toLowerCase() },
  });

  // Use the same error when the password is wrong or the account is inactive.
  const passwordIsCorrect =
    user && user.active && await verify(parsed.data.password, user.password);

  if (!passwordIsCorrect) {
    throw new HttpError(401, 'That email and password combination did not work.');
  }

  // Remove this user's previous unused code.
  await db.loginChallenge.deleteMany({
    where: { userId: user.id },
  });

  const code = String(randomInt(100000, 1000000));
  const challenge = await db.loginChallenge.create({
    data: {
      userId: user.id,
      codeHash: await hash(code),
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
    },
  });

  try {
    // Send the code to the email address saved for this user.
    await sendLoginCode(user.email, code);
  } catch (error) {
    console.error('Could not send sign-in code email:', error);

    await db.loginChallenge.deleteMany({
      where: { id: challenge.id },
    });

    throw new HttpError(503, 'Could not send the sign-in code. Please try again later.');
  }

  // Login is not complete yet; the user must enter the code.
  res.json({
    challengeId: challenge.id,
    message: 'A sign-in code was sent to your email.',
  });
}));

router.post('/verify-2fa', authLimiter, wrap(async (req, res) => {
  const parsed = codeSchema.safeParse(req.body);

  if (!parsed.success) {
    const fields = {};
    for (const issue of parsed.error.issues) {
      fields[issue.path.join('.')] = issue.message;
    }
    throw new HttpError(400, 'Enter the 6-digit code.', fields);
  }

  const challenge = await db.loginChallenge.findUnique({
    where: { id: parsed.data.challengeId },
  });

  const now = new Date();

  if (
    !challenge ||
    challenge.usedAt ||
    challenge.expiresAt <= now ||
    challenge.attempts >= 5
  ) {
    throw new HttpError(401, 'The code is invalid or expired. Sign in again to get a new one.');
  }

  const codeIsCorrect = await verify(parsed.data.code, challenge.codeHash);

  if (!codeIsCorrect) {
    await db.loginChallenge.updateMany({
      where: {
        id: challenge.id,
        usedAt: null,
        attempts: { lt: 5 },
      },
      data: {
        attempts: { increment: 1 },
      },
    });

    throw new HttpError(401, 'The code is incorrect. Check it and try again.');
  }

  // A code can only be used once.
  const markedUsed = await db.loginChallenge.updateMany({
    where: {
      id: challenge.id,
      usedAt: null,
      expiresAt: { gt: new Date() },
      attempts: { lt: 5 },
    },
    data: {
      usedAt: new Date(),
    },
  });

  if (markedUsed.count !== 1) {
    throw new HttpError(401, 'The code is invalid or expired. Sign in again to get a new one.');
  }

  const user = await db.user.findUnique({
    where: { id: challenge.userId },
  });

  if (!user || !user.active) {
    throw new HttpError(401, 'This account is no longer active.');
  }

  // Issue a token only after both the password and email code are correct.
  res.json({
    token: sign(user),
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    },
  });
}));

router.get('/me', requireAuth, (req, res) => res.json(req.user));

export default router;