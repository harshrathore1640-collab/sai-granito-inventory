import { Hono } from 'hono';
import { updateSettingsSchema } from '@shared/schemas';
import type { AppEnv } from '../types';
import { requireAuth, requireRole } from '../lib/auth';
import { bumpSyncState, GLOBAL_SYNC_HUB_NAME } from '../lib/sync';

export const settingsRoutes = new Hono<AppEnv>();

settingsRoutes.use('*', requireAuth());

const DEFAULT_SETTINGS = {
  companyName: 'Sai Granito Natural Stone Exports',
  defaultUnit: 'sq_ft',
  defaultLowStockThreshold: 200,
  defaultHoldExpiryDays: 7,
  whatsappHeader: 'Sai Granito Natural Stone Exports — Live Stock Availability',
  whatsappFooter: 'Contact our export desk to confirm lot booking & dispatch.',
};

async function readSettingsMap(d1: D1Database) {
  const rows = await d1.prepare(`SELECT key, value FROM app_settings`).all<{ key: string; value: string }>();
  const map: Record<string, string> = {};
  for (const r of rows.results ?? []) {
    map[r.key] = r.value;
  }
  return {
    companyName: map.companyName ?? DEFAULT_SETTINGS.companyName,
    defaultUnit: map.defaultUnit ?? DEFAULT_SETTINGS.defaultUnit,
    defaultLowStockThreshold: Number(map.defaultLowStockThreshold ?? DEFAULT_SETTINGS.defaultLowStockThreshold),
    defaultHoldExpiryDays: Number(map.defaultHoldExpiryDays ?? DEFAULT_SETTINGS.defaultHoldExpiryDays),
    whatsappHeader: map.whatsappHeader ?? DEFAULT_SETTINGS.whatsappHeader,
    whatsappFooter: map.whatsappFooter ?? DEFAULT_SETTINGS.whatsappFooter,
  };
}

settingsRoutes.get('/public', async (c) => {
  const settings = await readSettingsMap(c.env.DB);
  return c.json({ settings });
});

settingsRoutes.get('/', requireRole('admin'), async (c) => {
  const settings = await readSettingsMap(c.env.DB);
  return c.json({ settings });
});

settingsRoutes.patch('/', requireRole('admin'), async (c) => {
  const user = c.get('user')!;
  const body = await c.req.json().catch(() => null);
  const parsed = updateSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid settings payload' }, 400);
  }

  const now = new Date().toISOString();
  const entries = Object.entries(parsed.data).filter(([, v]) => v !== undefined);
  if (entries.length > 0) {
    const stmts = entries.map(([k, v]) =>
      c.env.DB.prepare(
        `INSERT INTO app_settings (key, value, updated_by, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           value = excluded.value,
           updated_by = excluded.updated_by,
           updated_at = excluded.updated_at`,
      ).bind(k, String(v), user.id, now),
    );
    await c.env.DB.batch(stmts);
    await bumpSyncState(c.env.DB, 'SETTINGS_UPDATED');
  }

  const settings = await readSettingsMap(c.env.DB);
  return c.json({ settings });
});

export const notificationsRoutes = new Hono<AppEnv>();
notificationsRoutes.use('*', requireAuth());

notificationsRoutes.get('/', async (c) => {
  const user = c.get('user')!;
  const rows = await c.env.DB.prepare(
    `SELECT * FROM notifications
     WHERE (target_role = 'all' OR target_role = ?)
       AND (target_user_id IS NULL OR target_user_id = ?)
     ORDER BY created_at DESC
     LIMIT 30`,
  )
    .bind(user.role, user.id)
    .all();

  const items = rows.results ?? [];
  const unreadCount = items.filter((n: Record<string, unknown>) => Number(n.is_read) === 0).length;
  return c.json({ items, unreadCount });
});

notificationsRoutes.post('/read-all', async (c) => {
  const user = c.get('user')!;
  await c.env.DB.prepare(
    `UPDATE notifications
     SET is_read = 1
     WHERE (target_role = 'all' OR target_role = ?)
       AND (target_user_id IS NULL OR target_user_id = ?)`,
  )
    .bind(user.role, user.id)
    .run();
  return c.json({ ok: true });
});

notificationsRoutes.patch('/:id/read', async (c) => {
  const id = c.req.param('id');
  await c.env.DB.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ?`).bind(id).run();
  return c.json({ ok: true });
});

export const syncRoutes = new Hono<AppEnv>();
syncRoutes.use('*', requireAuth());

syncRoutes.get('/version', async (c) => {
  const row = await c.env.DB.prepare(`SELECT version, last_action, updated_at FROM sync_state WHERE id = 1`).first();
  return c.json(row ?? { version: 1, last_action: 'init', updated_at: new Date().toISOString() });
});

syncRoutes.get('/ws', async (c) => {
  const upgrade = c.req.header('Upgrade');
  if (!upgrade || upgrade.toLowerCase() !== 'websocket') {
    return c.json({ error: 'Expected Upgrade: websocket' }, 426);
  }
  if (!c.env.INVENTORY_SYNC_HUB) {
    return c.json({ error: 'Durable Object sync hub is not configured' }, 503);
  }

  const user = c.get('user')!;
  const stub = c.env.INVENTORY_SYNC_HUB.getByName(GLOBAL_SYNC_HUB_NAME);
  const headers = new Headers(c.req.raw.headers);
  headers.set('x-sg-user-id', user.id);
  headers.set('x-sg-user-name', user.name);
  headers.set('x-sg-user-role', user.role);

  return stub.fetch(new Request(c.req.url, { headers }));
});

syncRoutes.get('/hub-stats', async (c) => {
  if (!c.env.INVENTORY_SYNC_HUB) {
    return c.json({ connectedClients: 0, recentEvents: [] });
  }
  const stub = c.env.INVENTORY_SYNC_HUB.getByName(GLOBAL_SYNC_HUB_NAME);
  const stats = await stub.getStats();
  return c.json(stats);
});
