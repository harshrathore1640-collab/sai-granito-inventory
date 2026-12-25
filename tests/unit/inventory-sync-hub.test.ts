import { beforeAll, describe, expect, it } from 'vitest';
import { env, runInDurableObject, SELF } from 'cloudflare:test';
import { InventorySyncHub } from '../../src/worker/index';
import { hashPassword } from '../../src/worker/lib/crypto';
import migrationSql from '../../drizzle/migrations/0000_keen_doctor_strange.sql?raw';

describe('InventorySyncHub Hibernatable WebSocket Durable Object', () => {
  let adminCookie = '';

  beforeAll(async () => {
    const statements = migrationSql
      .split('--> statement-breakpoint')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const stmt of statements) {
      await env.DB.prepare(stmt).run();
    }

    const now = new Date().toISOString();
    const adminHash = await hashPassword('Admin@1234');
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO users (id, name, email, phone, password_hash, role, status, created_at, updated_at)
         VALUES ('u_do_admin', 'DO Admin', 'admin@saigranito.com', '', ?, 'admin', 'active', ?, ?)`,
      ).bind(adminHash, now, now),
      env.DB.prepare(
        `INSERT INTO warehouses (id, code, name, city, address, manager_name, phone, aisle_count, rack_count, capacity_sq_ft, status, created_at, updated_at)
         VALUES ('wh_do', 'WH-DO', 'Kishangarh Yard', 'Kishangarh', '', '', '', 5, 8, 100000, 'active', ?, ?)`,
      ).bind(now, now),
      env.DB.prepare(
        `INSERT INTO materials (id, sku, name, category, color, origin, description, additional_images, videos, reorder_level, default_unit, status, created_by, created_at, updated_at)
         VALUES ('mat_do', 'SG-DO-001', 'Ottoman Marble', 'Marble', 'Beige / Cream', 'Turkey', 'Ottoman', '[]', '[]', 200, 'sq_ft', 'active', 'u_do_admin', ?, ?)`,
      ).bind(now, now),
      env.DB.prepare(
        `INSERT INTO lots (id, lot_number, material_id, thickness_mm, process, slab_count, quantity_unit, initial_qty, available_qty, held_qty, sold_qty, low_stock_threshold, warehouse_id, rack_location, aisle, bay, photographs, videos, arrival_date, supplier_name, notes, status, created_at, updated_at)
         VALUES ('lot_do_1', 'OTT-DO-1', 'mat_do', 18, 'Polished', 20, 'sq_ft', 1000, 1000, 0, 0, 200, 'wh_do', 'Aisle 1 - Rack A', 1, 'A', '[]', '[]', '2026-12-01', 'Anatolia', '', 'available', ?, ?)`,
      ).bind(now, now),
    ]);

    const loginRes = await SELF.fetch('http://example.com/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@saigranito.com', password: 'Admin@1234' }),
    });
    expect(loginRes.status).toBe(200);
    const match = (loginRes.headers.get('set-cookie') ?? '').match(/sg_session=[^;]+/);
    if (!match) throw new Error('Missing sg_session cookie');
    adminCookie = match[0];
  });

  it('persists sync events in Durable Object SQLite storage and isolates instances', async () => {
    const hubA = env.INVENTORY_SYNC_HUB.getByName('hub-isolation-a');
    const hubB = env.INVENTORY_SYNC_HUB.getByName('hub-isolation-b');

    const res = await hubA.publishStockEvent({
      action: 'HOLD',
      lotId: 'lot_do_1',
      actorName: 'DO Admin',
      summary: 'Held 50 sq. ft.',
    });
    expect(res.eventId).toMatch(/^evt_/);

    await runInDurableObject(hubA, async (instance, state) => {
      expect(instance).toBeInstanceOf(InventorySyncHub);
      const rows = state.storage.sql
        .exec<{ action: string; lot_id: string }>('SELECT action, lot_id FROM sync_events')
        .toArray();
      expect(rows).toEqual([{ action: 'HOLD', lot_id: 'lot_do_1' }]);
    });

    const statsB = await hubB.getStats();
    expect(statsB.recentEvents).toHaveLength(0);
  });

  it('requires authentication and Upgrade: websocket on /api/sync/ws', async () => {
    const unauth = await SELF.fetch('http://example.com/api/sync/ws');
    expect(unauth.status).toBe(401);

    const noUpgrade = await SELF.fetch('http://example.com/api/sync/ws', {
      headers: { Cookie: adminCookie },
    });
    expect(noUpgrade.status).toBe(426);
  });

  it('streams real-time STOCK_SYNC broadcasts over hibernatable WebSockets when stock changes', async () => {
    const wsRes = await SELF.fetch('http://example.com/api/sync/ws', {
      headers: {
        Upgrade: 'websocket',
        Cookie: adminCookie,
      },
    });
    expect(wsRes.status).toBe(101);
    const ws = wsRes.webSocket;
    expect(ws).toBeDefined();
    if (!ws) return;

    const received: string[] = [];
    let resolveNext: ((msg: string) => void) | null = null;
    const waitForMessage = () =>
      new Promise<string>((resolve) => {
        if (received.length > 0) {
          resolve(received.shift()!);
        } else {
          resolveNext = resolve;
        }
      });

    ws.addEventListener('message', (evt) => {
      const text = String(evt.data);
      if (resolveNext) {
        const fn = resolveNext;
        resolveNext = null;
        fn(text);
      } else {
        received.push(text);
      }
    });
    ws.accept();

    const welcome = JSON.parse(await waitForMessage());
    expect(welcome.type).toBe('WELCOME');
    expect(welcome.connectedClients).toBeGreaterThanOrEqual(1);

    // Ping auto-response works without waking DO logic
    ws.send('ping');
    expect(await waitForMessage()).toBe('pong');

    // Triggering a real stock mutation broadcasts STOCK_SYNC over WebSocket
    const holdRes = await SELF.fetch('http://example.com/api/stock/hold', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminCookie,
      },
      body: JSON.stringify({
        lotId: 'lot_do_1',
        quantity: 25,
        customerName: 'WS Broadcast Client',
      }),
    });
    expect(holdRes.status).toBe(201);

    const syncMsg = JSON.parse(await waitForMessage());
    expect(syncMsg.type).toBe('STOCK_SYNC');
    expect(syncMsg.event.action).toBe('HOLD');
    expect(syncMsg.event.lotId).toBe('lot_do_1');

    ws.close(1000, 'Done');
  });
});
