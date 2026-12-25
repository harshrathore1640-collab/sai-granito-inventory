import { beforeAll, describe, expect, it } from 'vitest';
import { env } from 'cloudflare:test';
import app from '../../src/worker/index';
import { hashPassword } from '../../src/worker/lib/crypto';
import migrationSql from '../../drizzle/migrations/0000_keen_doctor_strange.sql?raw';

async function apiReq(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    cookie?: string;
    formData?: FormData;
  } = {},
) {
  const headers = new Headers();
  if (options.cookie) headers.set('Cookie', options.cookie);
  let body: BodyInit | undefined;
  if (options.formData) {
    body = options.formData;
  } else if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(options.body);
  }
  const req = new Request(`http://localhost${path}`, {
    method: options.method ?? 'GET',
    headers,
    body,
  });
  const res = await app.request(req, undefined, env);
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { res, json, headers: res.headers };
}

async function loginAs(email: string, password: string): Promise<string> {
  const { res, json } = await apiReq('/api/auth/login', {
    method: 'POST',
    body: { email, password },
  });
  expect(res.status, `Login failed for ${email}: ${JSON.stringify(json)}`).toBe(200);
  const setCookie = res.headers.get('set-cookie') ?? '';
  const match = setCookie.match(/sg_session=[^;]+/);
  if (!match) throw new Error('Missing sg_session cookie');
  return match[0];
}

describe('Sai Granito Workers API, RBAC, and transactional stock state machine', () => {
  let adminCookie = '';
  let sales1Cookie = '';
  let sales2Cookie = '';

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
    const salesHash = await hashPassword('Sales@1234');

    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO users (id, name, email, phone, password_hash, role, status, created_at, updated_at)
         VALUES ('u_admin', 'Admin User', 'admin@saigranito.com', '', ?, 'admin', 'active', ?, ?)`,
      ).bind(adminHash, now, now),
      env.DB.prepare(
        `INSERT INTO users (id, name, email, phone, password_hash, role, status, created_at, updated_at)
         VALUES ('u_sales1', 'Sales One', 'sales1@saigranito.com', '', ?, 'salesman', 'active', ?, ?)`,
      ).bind(salesHash, now, now),
      env.DB.prepare(
        `INSERT INTO users (id, name, email, phone, password_hash, role, status, created_at, updated_at)
         VALUES ('u_sales2', 'Sales Two', 'sales2@saigranito.com', '', ?, 'salesman', 'active', ?, ?)`,
      ).bind(salesHash, now, now),
      env.DB.prepare(
        `INSERT INTO warehouses (id, code, name, city, address, manager_name, phone, aisle_count, rack_count, capacity_sq_ft, status, created_at, updated_at)
         VALUES ('wh_1', 'WH-KISH', 'Kishangarh Yard', 'Kishangarh', '', '', '', 5, 8, 100000, 'active', ?, ?)`,
      ).bind(now, now),
      env.DB.prepare(
        `INSERT INTO materials (id, sku, name, category, color, origin, description, additional_images, videos, reorder_level, default_unit, status, created_by, created_at, updated_at)
         VALUES ('mat_ott', 'SG-MAR-001', 'Ottoman Marble', 'Marble', 'Beige / Cream', 'Turkey', 'Ottoman', '[]', '[]', 200, 'sq_ft', 'active', 'u_admin', ?, ?)`,
      ).bind(now, now),
      env.DB.prepare(
        `INSERT INTO lots (id, lot_number, material_id, thickness_mm, process, slab_count, quantity_unit, initial_qty, available_qty, held_qty, sold_qty, low_stock_threshold, warehouse_id, rack_location, aisle, bay, photographs, videos, arrival_date, supplier_name, notes, status, created_at, updated_at)
         VALUES ('lot_ott_1', 'OTT-001', 'mat_ott', 18, 'Polished', 30, 'sq_ft', 1000, 1000, 0, 0, 200, 'wh_1', 'Aisle 1 - Rack C', 1, 'C', '[]', '[]', '2026-12-01', 'Anatolia', '', 'available', ?, ?)`,
      ).bind(now, now),
      env.DB.prepare(
        `INSERT INTO lots (id, lot_number, material_id, thickness_mm, process, slab_count, quantity_unit, initial_qty, available_qty, held_qty, sold_qty, low_stock_threshold, warehouse_id, rack_location, aisle, bay, photographs, videos, arrival_date, supplier_name, notes, status, created_at, updated_at)
         VALUES ('lot_ott_2', 'OTT-002', 'mat_ott', 20, 'Honed', 24, 'sq_ft', 850, 850, 0, 0, 200, 'wh_1', 'Aisle 2 - Rack C', 2, 'C', '[]', '[]', '2026-12-01', 'Anatolia', '', 'available', ?, ?)`,
      ).bind(now, now),
    ]);

    adminCookie = await loginAs('admin@saigranito.com', 'Admin@1234');
    sales1Cookie = await loginAs('sales1@saigranito.com', 'Sales@1234');
    sales2Cookie = await loginAs('sales2@saigranito.com', 'Sales@1234');
  });

  it('enforces authentication and Admin-only RBAC on restricted routes', async () => {
    const unauth = await apiReq('/api/materials');
    expect(unauth.res.status).toBe(401);

    const salesStockIn = await apiReq('/api/stock/in', {
      method: 'POST',
      cookie: sales1Cookie,
      body: {
        mode: 'existing_lot',
        lotId: 'lot_ott_1',
        quantity: 50,
        source: 'Test',
        reason: 'Test',
      },
    });
    expect(salesStockIn.res.status).toBe(403);

    const salesReports = await apiReq('/api/reports/overview', { cookie: sales1Cookie });
    expect(salesReports.res.status).toBe(403);

    const salesUsers = await apiReq('/api/users', { cookie: sales1Cookie });
    expect(salesUsers.res.status).toBe(403);

    const salesSettings = await apiReq('/api/settings', { cookie: sales1Cookie });
    expect(salesSettings.res.status).toBe(403);
  });

  it('supports searching Ottoman and returning all associated lots with quantities', async () => {
    const { res, json } = await apiReq('/api/materials?search=Ottoman', {
      cookie: sales1Cookie,
    });
    expect(res.status).toBe(200);
    expect(json.items).toHaveLength(1);
    expect(json.items[0].name).toBe('Ottoman Marble');
    expect(json.items[0].lots).toHaveLength(2);
    expect(json.items[0].availableByUnit.sq_ft).toBe(1850);
  });

  it('executes HOLD -> RELEASE -> SELL_RESERVED -> SOLD -> STOCK_IN with exact invariants', async () => {
    // 1. HOLD 200 (Before: Available 1000, Held 0 -> After: Available 800, Held 200)
    const holdRes = await apiReq('/api/stock/hold', {
      method: 'POST',
      cookie: sales1Cookie,
      body: {
        lotId: 'lot_ott_1',
        quantity: 200,
        customerName: 'Oberoi Interiors',
      },
    });
    expect(holdRes.res.status).toBe(201);
    expect(holdRes.json.lot.available_qty).toBe(800);
    expect(holdRes.json.lot.held_qty).toBe(200);
    const holdId = holdRes.json.hold.id as string;

    // Salesman 2 cannot release Salesman 1's hold
    const forbiddenRelease = await apiReq('/api/stock/release', {
      method: 'POST',
      cookie: sales2Cookie,
      body: { holdId, quantity: 50 },
    });
    expect(forbiddenRelease.res.status).toBe(403);

    // 2. RELEASE 100 (Before: Available 800, Held 200 -> After: Available 900, Held 100)
    const releaseRes = await apiReq('/api/stock/release', {
      method: 'POST',
      cookie: sales1Cookie,
      body: { holdId, quantity: 100, reason: 'Partial release' },
    });
    expect(releaseRes.res.status).toBe(200);
    expect(releaseRes.json.lot.available_qty).toBe(900);
    expect(releaseRes.json.lot.held_qty).toBe(100);

    // Reject over-release (> 100 held)
    const overRelease = await apiReq('/api/stock/release', {
      method: 'POST',
      cookie: sales1Cookie,
      body: { holdId, quantity: 150 },
    });
    expect(overRelease.res.status).toBe(409);

    // 3. SELL_RESERVED 100 (Held 100 -> 0, Sold 0 -> 100, Available MUST STAY 900!)
    const sellReserved = await apiReq('/api/stock/sell-reserved', {
      method: 'POST',
      cookie: sales1Cookie,
      body: { holdId, quantity: 100, referenceNo: 'INV-001' },
    });
    expect(sellReserved.res.status).toBe(200);
    expect(sellReserved.json.lot.available_qty).toBe(900);
    expect(sellReserved.json.lot.held_qty).toBe(0);
    expect(sellReserved.json.lot.sold_qty).toBe(100);

    // 4. Direct SOLD with fractional quantity 50.25 (Available 900 -> 849.75, Sold 100 -> 150.25)
    const directSold = await apiReq('/api/stock/sold', {
      method: 'POST',
      cookie: sales1Cookie,
      body: {
        lotId: 'lot_ott_1',
        quantity: 50.25,
        customerName: 'Lotus Studios',
      },
    });
    expect(directSold.res.status).toBe(200);
    expect(directSold.json.lot.available_qty).toBe(849.75);
    expect(directSold.json.lot.sold_qty).toBe(150.25);

    // Reject holding more than available
    const overHold = await apiReq('/api/stock/hold', {
      method: 'POST',
      cookie: sales1Cookie,
      body: {
        lotId: 'lot_ott_1',
        quantity: 900,
        customerName: 'Too Big',
      },
    });
    expect(overHold.res.status).toBe(409);

    // Reject zero/negative quantity
    const badQty = await apiReq('/api/stock/hold', {
      method: 'POST',
      cookie: sales1Cookie,
      body: { lotId: 'lot_ott_1', quantity: -10, customerName: 'Invalid' },
    });
    expect(badQty.res.status).toBe(400);

    // 5. STOCK_IN 150.25 by Admin (Available 849.75 -> 1000)
    const stockIn = await apiReq('/api/stock/in', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        mode: 'existing_lot',
        lotId: 'lot_ott_1',
        quantity: 150.25,
        source: 'Anatolia Quarry',
        reason: 'Container replenishment',
      },
    });
    expect(stockIn.res.status).toBe(201);
    expect(stockIn.json.lot.available_qty).toBe(1000);

    // Salesman 2 sees 0 transactions in own history while Salesman 1 sees their 4 transactions
    const s2Tx = await apiReq('/api/stock/transactions', { cookie: sales2Cookie });
    expect(s2Tx.json.items).toHaveLength(0);

    const s1Tx = await apiReq('/api/stock/transactions', { cookie: sales1Cookie });
    expect(s1Tx.json.items).toHaveLength(4);
  });

  it('uploads media to edge storage (KV/R2) and serves it with CDN cache headers', async () => {
    const form = new FormData();
    const bytes = new Uint8Array([82, 73, 70, 70, 1, 2, 3, 4]);
    form.append('file', new File([bytes], 'slab.webp', { type: 'image/webp' }));
    form.append('entityType', 'material');
    form.append('entityId', 'mat_ott');

    const upload = await apiReq('/api/media/upload', {
      method: 'POST',
      cookie: adminCookie,
      formData: form,
    });
    expect(upload.res.status).toBe(201);
    const url = upload.json.asset.url as string;
    expect(url).toMatch(/^\/media\/material\//);

    const fetchMedia = await apiReq(url);
    expect(fetchMedia.res.status).toBe(200);
    expect(fetchMedia.headers.get('cache-control')).toContain('immutable');
  });
});
