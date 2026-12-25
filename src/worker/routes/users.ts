import { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import { createUserSchema, updateUserSchema } from '@shared/schemas';
import { getDb, users } from '@/db';
import type { AppEnv } from '../types';
import { requireRole } from '../lib/auth';
import { generateId, hashPassword } from '../lib/crypto';
import { bumpSyncState } from '../lib/sync';

export const usersRoutes = new Hono<AppEnv>();

usersRoutes.use('*', requireRole('admin'));

usersRoutes.get('/', async (c) => {
  const d1 = c.env.DB;
  const rows = await d1
    .prepare(
      `SELECT
         u.id, u.name, u.email, u.phone, u.role, u.status, u.avatar_url, u.last_login_at, u.created_at, u.updated_at,
         COUNT(DISTINCT CASE WHEN h.status IN ('active', 'partially_fulfilled') THEN h.id END) AS active_holds_count,
         COUNT(CASE WHEN t.action IN ('SOLD', 'SELL_RESERVED') THEN 1 END) AS total_sales_count,
         ROUND(COALESCE(SUM(CASE WHEN t.action IN ('SOLD', 'SELL_RESERVED') AND t.quantity_unit = 'sq_ft' THEN t.quantity ELSE 0 END), 0), 4) AS sold_sq_ft
       FROM users u
       LEFT JOIN lot_holds h ON h.salesman_id = u.id
       LEFT JOIN stock_transactions t ON t.user_id = u.id
       GROUP BY u.id
       ORDER BY u.role ASC, u.name ASC`,
    )
    .all();

  return c.json({ items: rows.results ?? [] });
});

usersRoutes.post('/', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createUserSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid user payload' }, 400);
  }

  const db = getDb(c.env.DB);
  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, parsed.data.email))
    .limit(1);
  if (existing[0]) {
    return c.json({ error: `User with email "${parsed.data.email}" already exists` }, 409);
  }

  const id = generateId('usr');
  const now = new Date().toISOString();
  const passwordHash = await hashPassword(parsed.data.password);

  await db.insert(users).values({
    id,
    name: parsed.data.name,
    email: parsed.data.email,
    phone: parsed.data.phone ?? '',
    passwordHash,
    role: parsed.data.role,
    status: parsed.data.status ?? 'active',
    avatarUrl: null,
    lastLoginAt: null,
    createdAt: now,
    updatedAt: now,
  });

  await bumpSyncState(c.env.DB, 'USER_CREATED');

  return c.json(
    {
      user: {
        id,
        name: parsed.data.name,
        email: parsed.data.email,
        phone: parsed.data.phone ?? '',
        role: parsed.data.role,
        status: parsed.data.status ?? 'active',
        createdAt: now,
      },
    },
    201,
  );
});

usersRoutes.patch('/:id', async (c) => {
  const currentUser = c.get('user')!;
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = updateUserSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid user update' }, 400);
  }

  const db = getDb(c.env.DB);
  const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
  const target = rows[0];
  if (!target) {
    return c.json({ error: 'User not found' }, 404);
  }

  if (id === currentUser.id && parsed.data.status === 'inactive') {
    return c.json({ error: 'You cannot deactivate your own admin account' }, 400);
  }
  if (id === currentUser.id && parsed.data.role && parsed.data.role !== 'admin') {
    return c.json({ error: 'You cannot downgrade your own admin role' }, 400);
  }

  const updates: Partial<typeof users.$inferInsert> = {
    updatedAt: new Date().toISOString(),
  };
  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if (parsed.data.phone !== undefined) updates.phone = parsed.data.phone;
  if (parsed.data.role !== undefined) updates.role = parsed.data.role;
  if (parsed.data.status !== undefined) updates.status = parsed.data.status;
  if (parsed.data.password) {
    updates.passwordHash = await hashPassword(parsed.data.password);
  }

  await db.update(users).set(updates).where(eq(users.id, id));
  await bumpSyncState(c.env.DB, 'USER_UPDATED');

  return c.json({
    user: {
      id: target.id,
      name: updates.name ?? target.name,
      email: target.email,
      phone: updates.phone ?? target.phone,
      role: updates.role ?? target.role,
      status: updates.status ?? target.status,
    },
  });
});
