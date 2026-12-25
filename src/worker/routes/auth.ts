import { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import {
  changePasswordSchema,
  loginSchema,
  updateProfileSchema,
} from '@shared/schemas';
import { getDb, sessions, users } from '@/db';
import type { AppEnv } from '../types';
import {
  clearSessionCookie,
  requireAuth,
  SESSION_TTL_SECONDS,
  setSessionCookie,
} from '../lib/auth';
import {
  generateId,
  generateSessionToken,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from '../lib/crypto';

export const authRoutes = new Hono<AppEnv>();

authRoutes.get('/me', (c) => {
  const user = c.get('user');
  return c.json({
    user,
    demoQuickLoginEnabled: c.env.ENABLE_DEMO_QUICK_LOGIN === 'true',
  });
});

authRoutes.post('/login', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid login credentials' },
      400,
    );
  }

  const db = getDb(c.env.DB);
  const rows = await db
    .select()
    .from(users)
    .where(eq(users.email, parsed.data.email))
    .limit(1);

  const user = rows[0];
  if (!user) {
    return c.json({ error: 'Invalid email or password' }, 401);
  }
  if (user.status !== 'active') {
    return c.json({ error: 'Account is deactivated. Contact your administrator.' }, 403);
  }

  const ok = await verifyPassword(parsed.data.password, user.passwordHash);
  if (!ok) {
    return c.json({ error: 'Invalid email or password' }, 401);
  }

  const rawToken = generateSessionToken();
  const tokenHash = await sha256Hex(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_SECONDS * 1000).toISOString();

  await db.insert(sessions).values({
    id: generateId('ses'),
    userId: user.id,
    tokenHash,
    expiresAt,
    ipAddress: c.req.header('cf-connecting-ip') ?? null,
    userAgent: c.req.header('user-agent')?.slice(0, 255) ?? null,
    createdAt: now.toISOString(),
  });

  await db
    .update(users)
    .set({ lastLoginAt: now.toISOString(), updatedAt: now.toISOString() })
    .where(eq(users.id, user.id));

  setSessionCookie(c, rawToken);

  return c.json({
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      status: user.status,
      avatarUrl: user.avatarUrl,
    },
  });
});

authRoutes.post('/logout', async (c) => {
  const sessionId = c.get('sessionId');
  if (sessionId) {
    const db = getDb(c.env.DB);
    await db.delete(sessions).where(eq(sessions.id, sessionId));
  }
  clearSessionCookie(c);
  return c.json({ ok: true });
});

authRoutes.patch('/profile', requireAuth(), async (c) => {
  const currentUser = c.get('user')!;
  const body = await c.req.json().catch(() => null);
  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid profile payload' }, 400);
  }

  const db = getDb(c.env.DB);
  const now = new Date().toISOString();
  await db
    .update(users)
    .set({
      name: parsed.data.name,
      phone: parsed.data.phone ?? '',
      updatedAt: now,
    })
    .where(eq(users.id, currentUser.id));

  return c.json({
    user: {
      ...currentUser,
      name: parsed.data.name,
      phone: parsed.data.phone ?? '',
    },
  });
});

authRoutes.post('/change-password', requireAuth(), async (c) => {
  const currentUser = c.get('user')!;
  const body = await c.req.json().catch(() => null);
  const parsed = changePasswordSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid password input' }, 400);
  }

  const db = getDb(c.env.DB);
  const row = await db.select().from(users).where(eq(users.id, currentUser.id)).limit(1);
  if (!row[0]) {
    return c.json({ error: 'User not found' }, 404);
  }

  const matches = await verifyPassword(parsed.data.currentPassword, row[0].passwordHash);
  if (!matches) {
    return c.json({ error: 'Current password is incorrect' }, 400);
  }

  const nextHash = await hashPassword(parsed.data.newPassword);
  await db
    .update(users)
    .set({ passwordHash: nextHash, updatedAt: new Date().toISOString() })
    .where(eq(users.id, currentUser.id));

  return c.json({ ok: true });
});
