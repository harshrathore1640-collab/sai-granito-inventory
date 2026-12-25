import type { Context } from 'hono';
import { Hono } from 'hono';
import {
  stockHoldSchema,
  stockInSchema,
  stockReleaseSchema,
  stockSellReservedSchema,
  stockSoldSchema,
} from '@shared/schemas';
import { roundQty, type UnitTotals } from '@shared/quantity';
import type { QuantityUnit } from '@shared/constants';
import type { AppEnv } from '../types';
import { requireAuth, requireRole } from '../lib/auth';
import { publishSyncEvent } from '../lib/sync';
import {
  holdStock,
  releaseHold,
  sellDirect,
  sellReservedHold,
  stockInExisting,
  stockInNewLot,
  StockOperationError,
} from '../lib/stock-service';

export const stockRoutes = new Hono<AppEnv>();

stockRoutes.use('*', requireAuth());

function handleStockError(c: Context<AppEnv>, err: unknown) {
  if (err instanceof StockOperationError) {
    return c.json({ error: err.message }, err.status as 400 | 403 | 404 | 409);
  }
  const message = err instanceof Error ? err.message : 'Stock operation failed';
  return c.json({ error: message }, 400);
}

stockRoutes.post('/hold', async (c) => {
  const user = c.get('user')!;
  const body = await c.req.json().catch(() => null);
  const parsed = stockHoldSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid hold request' }, 400);
  }
  try {
    const result = await holdStock(c.env.DB, user, parsed.data);
    await publishSyncEvent(c.env, {
      action: 'HOLD',
      lotId: parsed.data.lotId,
      actorName: user.name,
      summary: `${user.name} held ${parsed.data.quantity} for ${parsed.data.customerName}`,
    });
    return c.json(result, 201);
  } catch (err) {
    return handleStockError(c, err);
  }
});

stockRoutes.post('/release', async (c) => {
  const user = c.get('user')!;
  const body = await c.req.json().catch(() => null);
  const parsed = stockReleaseSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid release request' }, 400);
  }
  try {
    const result = await releaseHold(c.env.DB, user, parsed.data);
    await publishSyncEvent(c.env, {
      action: 'RELEASE',
      actorName: user.name,
      summary: `${user.name} released ${parsed.data.quantity} from hold`,
    });
    return c.json(result);
  } catch (err) {
    return handleStockError(c, err);
  }
});

stockRoutes.post('/sold', async (c) => {
  const user = c.get('user')!;
  const body = await c.req.json().catch(() => null);
  const parsed = stockSoldSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid sale request' }, 400);
  }
  try {
    const result = await sellDirect(c.env.DB, user, parsed.data);
    await publishSyncEvent(c.env, {
      action: 'SOLD',
      lotId: parsed.data.lotId,
      actorName: user.name,
      summary: `${user.name} sold ${parsed.data.quantity} to ${parsed.data.customerName}`,
    });
    return c.json(result);
  } catch (err) {
    return handleStockError(c, err);
  }
});

stockRoutes.post('/sell-reserved', async (c) => {
  const user = c.get('user')!;
  const body = await c.req.json().catch(() => null);
  const parsed = stockSellReservedSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid reserved sale request' }, 400);
  }
  try {
    const result = await sellReservedHold(c.env.DB, user, parsed.data);
    await publishSyncEvent(c.env, {
      action: 'SELL_RESERVED',
      actorName: user.name,
      summary: `${user.name} converted ${parsed.data.quantity} hold to sale`,
    });
    return c.json(result);
  } catch (err) {
    return handleStockError(c, err);
  }
});

stockRoutes.post('/in', requireRole('admin'), async (c) => {
  const user = c.get('user')!;
  const body = await c.req.json().catch(() => null);
  const parsed = stockInSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid stock-in request' }, 400);
  }
  try {
    const result =
      parsed.data.mode === 'existing_lot'
        ? await stockInExisting(c.env.DB, user, parsed.data)
        : await stockInNewLot(c.env.DB, user, parsed.data);
    await publishSyncEvent(c.env, {
      action: 'STOCK_IN',
      actorName: user.name,
      summary: `${user.name} completed Stock In`,
    });
    return c.json(result, 201);
  } catch (err) {
    return handleStockError(c, err);
  }
});

stockRoutes.get('/holds', async (c) => {
  const user = c.get('user')!;
  const d1 = c.env.DB;
  const status = (c.req.query('status') ?? 'open').trim();
  const search = (c.req.query('search') ?? '').trim();
  const salesmanId = (c.req.query('salesmanId') ?? '').trim();
  const page = Math.max(1, Number.parseInt(c.req.query('page') ?? '1', 10) || 1);
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(c.req.query('pageSize') ?? '25', 10) || 25));
  const offset = (page - 1) * pageSize;

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (user.role === 'salesman') {
    conditions.push(`h.salesman_id = ?`);
    params.push(user.id);
  } else if (salesmanId && salesmanId !== 'all') {
    conditions.push(`h.salesman_id = ?`);
    params.push(salesmanId);
  }

  if (status === 'open') {
    conditions.push(`h.status IN ('active', 'partially_fulfilled') AND h.remaining_held_qty > 0`);
  } else if (status !== 'all') {
    conditions.push(`h.status = ?`);
    params.push(status);
  }

  if (search) {
    const like = `%${search}%`;
    conditions.push(
      `(h.customer_name LIKE ? OR h.project_ref LIKE ? OR l.lot_number LIKE ? OR m.name LIKE ? OR u.name LIKE ?)`,
    );
    params.push(like, like, like, like, like);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const countRow = await d1
    .prepare(
      `SELECT COUNT(*) AS total
       FROM lot_holds h
       INNER JOIN lots l ON l.id = h.lot_id
       INNER JOIN materials m ON m.id = h.material_id
       INNER JOIN users u ON u.id = h.salesman_id
       ${whereSql}`,
    )
    .bind(...params)
    .first<{ total: number }>();

  const rows = await d1
    .prepare(
      `SELECT
         h.*,
         l.lot_number, l.thickness_mm, l.process, l.rack_location, l.available_qty AS lot_available_qty,
         m.name AS material_name, m.sku AS material_sku, m.category AS material_category,
         w.name AS warehouse_name,
         u.name AS salesman_name, u.email AS salesman_email
       FROM lot_holds h
       INNER JOIN lots l ON l.id = h.lot_id
       INNER JOIN materials m ON m.id = h.material_id
       INNER JOIN warehouses w ON w.id = l.warehouse_id
       INNER JOIN users u ON u.id = h.salesman_id
       ${whereSql}
       ORDER BY h.created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .bind(...params, pageSize, offset)
    .all();

  const total = countRow?.total ?? 0;
  return c.json({
    items: rows.results ?? [],
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  });
});

stockRoutes.get('/transactions', async (c) => {
  const user = c.get('user')!;
  const d1 = c.env.DB;
  const action = (c.req.query('action') ?? 'all').trim();
  const search = (c.req.query('search') ?? '').trim();
  const userId = (c.req.query('userId') ?? '').trim();
  const startDate = (c.req.query('startDate') ?? '').trim();
  const endDate = (c.req.query('endDate') ?? '').trim();
  const page = Math.max(1, Number.parseInt(c.req.query('page') ?? '1', 10) || 1);
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(c.req.query('pageSize') ?? '30', 10) || 30));
  const offset = (page - 1) * pageSize;

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (user.role === 'salesman') {
    conditions.push(`t.user_id = ?`);
    params.push(user.id);
  } else if (userId && userId !== 'all') {
    conditions.push(`t.user_id = ?`);
    params.push(userId);
  }

  if (action && action !== 'all') {
    conditions.push(`t.action = ?`);
    params.push(action);
  }

  if (startDate) {
    conditions.push(`t.created_at >= ?`);
    params.push(`${startDate}T00:00:00.000Z`);
  }
  if (endDate) {
    conditions.push(`t.created_at <= ?`);
    params.push(`${endDate}T23:59:59.999Z`);
  }

  if (search) {
    const like = `%${search}%`;
    conditions.push(
      `(l.lot_number LIKE ? OR m.name LIKE ? OR m.sku LIKE ? OR t.source_or_customer LIKE ? OR t.reference_no LIKE ? OR u.name LIKE ?)`,
    );
    params.push(like, like, like, like, like, like);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const countRow = await d1
    .prepare(
      `SELECT COUNT(*) AS total
       FROM stock_transactions t
       INNER JOIN lots l ON l.id = t.lot_id
       INNER JOIN materials m ON m.id = t.material_id
       INNER JOIN users u ON u.id = t.user_id
       ${whereSql}`,
    )
    .bind(...params)
    .first<{ total: number }>();

  const rows = await d1
    .prepare(
      `SELECT
         t.*,
         l.lot_number, l.thickness_mm, l.process,
         m.name AS material_name, m.sku AS material_sku, m.category AS material_category,
         w.name AS warehouse_name,
         u.name AS user_name, u.role AS user_role
       FROM stock_transactions t
       INNER JOIN lots l ON l.id = t.lot_id
       INNER JOIN materials m ON m.id = t.material_id
       INNER JOIN warehouses w ON w.id = t.warehouse_id
       INNER JOIN users u ON u.id = t.user_id
       ${whereSql}
       ORDER BY t.created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .bind(...params, pageSize, offset)
    .all();

  const total = countRow?.total ?? 0;
  return c.json({
    items: rows.results ?? [],
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  });
});

stockRoutes.get('/sold', async (c) => {
  const user = c.get('user')!;
  const d1 = c.env.DB;
  const search = (c.req.query('search') ?? '').trim();
  const saleType = (c.req.query('saleType') ?? 'all').trim(); // all | direct | reserved
  const page = Math.max(1, Number.parseInt(c.req.query('page') ?? '1', 10) || 1);
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(c.req.query('pageSize') ?? '25', 10) || 25));
  const offset = (page - 1) * pageSize;

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (saleType === 'direct') {
    conditions.push(`t.action = 'SOLD'`);
  } else if (saleType === 'reserved') {
    conditions.push(`t.action = 'SELL_RESERVED'`);
  } else {
    conditions.push(`t.action IN ('SOLD', 'SELL_RESERVED')`);
  }

  if (user.role === 'salesman') {
    conditions.push(`t.user_id = ?`);
    params.push(user.id);
  }

  if (search) {
    const like = `%${search}%`;
    conditions.push(
      `(l.lot_number LIKE ? OR m.name LIKE ? OR t.source_or_customer LIKE ? OR t.reference_no LIKE ? OR u.name LIKE ?)`,
    );
    params.push(like, like, like, like, like);
  }

  const whereSql = `WHERE ${conditions.join(' AND ')}`;

  const summaryRows = await d1
    .prepare(
      `SELECT t.quantity_unit, ROUND(SUM(t.quantity), 4) AS total_qty, COUNT(*) AS cnt
       FROM stock_transactions t
       INNER JOIN lots l ON l.id = t.lot_id
       INNER JOIN materials m ON m.id = t.material_id
       INNER JOIN users u ON u.id = t.user_id
       ${whereSql}
       GROUP BY t.quantity_unit`,
    )
    .bind(...params)
    .all<{ quantity_unit: QuantityUnit; total_qty: number; cnt: number }>();

  const soldByUnit: UnitTotals = {};
  let totalOrders = 0;
  for (const r of summaryRows.results ?? []) {
    soldByUnit[r.quantity_unit] = roundQty(r.total_qty);
    totalOrders += r.cnt;
  }

  const rows = await d1
    .prepare(
      `SELECT
         t.*,
         l.lot_number, l.thickness_mm, l.process,
         m.name AS material_name, m.sku AS material_sku, m.category AS material_category,
         w.name AS warehouse_name,
         u.name AS user_name, u.role AS user_role
       FROM stock_transactions t
       INNER JOIN lots l ON l.id = t.lot_id
       INNER JOIN materials m ON m.id = t.material_id
       INNER JOIN warehouses w ON w.id = t.warehouse_id
       INNER JOIN users u ON u.id = t.user_id
       ${whereSql}
       ORDER BY t.created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .bind(...params, pageSize, offset)
    .all();

  return c.json({
    items: rows.results ?? [],
    summary: {
      totalOrders,
      soldByUnit,
    },
    pagination: {
      page,
      pageSize,
      total: totalOrders,
      totalPages: Math.max(1, Math.ceil(totalOrders / pageSize)),
    },
  });
});
