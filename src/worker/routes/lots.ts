import { Hono } from 'hono';
import { createLotSchema, updateLotSchema } from '@shared/schemas';
import { computeLotStatus, roundQty } from '@shared/quantity';
import type { AppEnv } from '../types';
import { requireAuth, requireRole } from '../lib/auth';
import { bumpSyncState, publishSyncEvent } from '../lib/sync';
import { StockOperationError, stockInNewLot } from '../lib/stock-service';

export const lotsRoutes = new Hono<AppEnv>();

lotsRoutes.use('*', requireAuth());

lotsRoutes.get('/', async (c) => {
  const d1 = c.env.DB;
  const search = (c.req.query('search') ?? '').trim();
  const materialId = (c.req.query('materialId') ?? '').trim();
  const warehouseId = (c.req.query('warehouseId') ?? '').trim();
  const category = (c.req.query('category') ?? '').trim();
  const process = (c.req.query('process') ?? '').trim();
  const thickness = c.req.query('thickness');
  const unit = (c.req.query('unit') ?? '').trim();
  const status = (c.req.query('status') ?? '').trim();
  const aisle = c.req.query('aisle');
  const bay = (c.req.query('bay') ?? '').trim();
  const sort = c.req.query('sort') ?? 'lot_asc';
  const page = Math.max(1, Number.parseInt(c.req.query('page') ?? '1', 10) || 1);
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(c.req.query('pageSize') ?? '25', 10) || 25));
  const offset = (page - 1) * pageSize;

  const conditions: string[] = [`m.status = 'active'`];
  const params: unknown[] = [];

  if (status === 'archived') {
    conditions.push(`l.status = 'archived'`);
  } else if (status && status !== 'all') {
    conditions.push(`l.status = ?`);
    params.push(status);
  } else {
    conditions.push(`l.status != 'archived'`);
  }

  if (materialId) {
    conditions.push(`l.material_id = ?`);
    params.push(materialId);
  }
  if (warehouseId && warehouseId !== 'all') {
    conditions.push(`l.warehouse_id = ?`);
    params.push(warehouseId);
  }
  if (category && category !== 'all') {
    conditions.push(`m.category = ?`);
    params.push(category);
  }
  if (process && process !== 'all') {
    conditions.push(`l.process = ?`);
    params.push(process);
  }
  if (thickness && thickness !== 'all') {
    conditions.push(`l.thickness_mm = ?`);
    params.push(Number(thickness));
  }
  if (unit && unit !== 'all') {
    conditions.push(`l.quantity_unit = ?`);
    params.push(unit);
  }
  if (aisle) {
    conditions.push(`l.aisle = ?`);
    params.push(Number(aisle));
  }
  if (bay) {
    conditions.push(`UPPER(l.bay) = UPPER(?)`);
    params.push(bay);
  }
  if (search) {
    const like = `%${search}%`;
    conditions.push(
      `(l.lot_number LIKE ? OR m.name LIKE ? OR m.sku LIKE ? OR l.rack_location LIKE ? OR l.supplier_name LIKE ?)`,
    );
    params.push(like, like, like, like, like);
  }

  const whereSql = `WHERE ${conditions.join(' AND ')}`;
  const orderMap: Record<string, string> = {
    lot_asc: 'l.lot_number ASC',
    lot_desc: 'l.lot_number DESC',
    available_desc: 'l.available_qty DESC',
    available_asc: 'l.available_qty ASC',
    newest: 'l.created_at DESC',
    material_asc: 'm.name ASC, l.lot_number ASC',
  };
  const orderBy = orderMap[sort] ?? 'l.lot_number ASC';

  const countRow = await d1
    .prepare(
      `SELECT COUNT(*) AS total
       FROM lots l
       INNER JOIN materials m ON m.id = l.material_id
       ${whereSql}`,
    )
    .bind(...params)
    .first<{ total: number }>();

  const rows = await d1
    .prepare(
      `SELECT
         l.*,
         m.name AS material_name,
         m.sku AS material_sku,
         m.category AS material_category,
         m.color AS material_color,
         m.primary_image_url AS material_image_url,
         w.name AS warehouse_name,
         w.code AS warehouse_code
       FROM lots l
       INNER JOIN materials m ON m.id = l.material_id
       INNER JOIN warehouses w ON w.id = l.warehouse_id
       ${whereSql}
       ORDER BY ${orderBy}
       LIMIT ? OFFSET ?`,
    )
    .bind(...params, pageSize, offset)
    .all<Record<string, unknown>>();

  const items = (rows.results ?? []).map((r) => ({
    ...r,
    photographs: safeJsonParse(r.photographs, []),
    videos: safeJsonParse(r.videos, []),
  }));

  const total = countRow?.total ?? 0;
  return c.json({
    items,
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  });
});

lotsRoutes.get('/:id', async (c) => {
  const user = c.get('user')!;
  const d1 = c.env.DB;
  const id = c.req.param('id');

  const lot = await d1
    .prepare(
      `SELECT
         l.*,
         m.name AS material_name,
         m.sku AS material_sku,
         m.category AS material_category,
         m.color AS material_color,
         m.origin AS material_origin,
         m.primary_image_url AS material_image_url,
         w.name AS warehouse_name,
         w.code AS warehouse_code,
         w.city AS warehouse_city
       FROM lots l
       INNER JOIN materials m ON m.id = l.material_id
       INNER JOIN warehouses w ON w.id = l.warehouse_id
       WHERE l.id = ?
       LIMIT 1`,
    )
    .bind(id)
    .first<Record<string, unknown>>();

  if (!lot) {
    return c.json({ error: 'Lot not found' }, 404);
  }

  const holdsSql =
    user.role === 'salesman'
      ? `SELECT h.*, u.name AS salesman_name
         FROM lot_holds h
         INNER JOIN users u ON u.id = h.salesman_id
         WHERE h.lot_id = ? AND h.salesman_id = ?
         ORDER BY h.created_at DESC`
      : `SELECT h.*, u.name AS salesman_name
         FROM lot_holds h
         INNER JOIN users u ON u.id = h.salesman_id
         WHERE h.lot_id = ?
         ORDER BY h.created_at DESC`;

  const holds = await d1
    .prepare(holdsSql)
    .bind(...(user.role === 'salesman' ? [id, user.id] : [id]))
    .all();

  const txSql =
    user.role === 'salesman'
      ? `SELECT t.*, u.name AS user_name
         FROM stock_transactions t
         INNER JOIN users u ON u.id = t.user_id
         WHERE t.lot_id = ? AND t.user_id = ?
         ORDER BY t.created_at DESC
         LIMIT 50`
      : `SELECT t.*, u.name AS user_name
         FROM stock_transactions t
         INNER JOIN users u ON u.id = t.user_id
         WHERE t.lot_id = ?
         ORDER BY t.created_at DESC
         LIMIT 50`;

  const transactions = await d1
    .prepare(txSql)
    .bind(...(user.role === 'salesman' ? [id, user.id] : [id]))
    .all();

  return c.json({
    lot: {
      ...lot,
      photographs: safeJsonParse(lot.photographs, []),
      videos: safeJsonParse(lot.videos, []),
    },
    holds: holds.results ?? [],
    transactions: transactions.results ?? [],
  });
});

lotsRoutes.post('/', requireRole('admin'), async (c) => {
  const user = c.get('user')!;
  const body = await c.req.json().catch(() => null);
  const parsed = createLotSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid lot payload' }, 400);
  }

  try {
    const result = await stockInNewLot(c.env.DB, user, {
      mode: 'new_lot',
      lot: parsed.data,
      source: parsed.data.supplierName || 'Direct Lot Entry',
      reason: 'Initial lot stock entry',
      referenceNo: '',
    });
    await publishSyncEvent(c.env, {
      action: 'STOCK_IN_NEW_LOT',
      materialId: parsed.data.materialId,
      actorName: user.name,
      summary: `Created lot ${parsed.data.lotNumber}`,
    });
    return c.json(result, 201);
  } catch (err) {
    if (err instanceof StockOperationError) {
      return c.json({ error: err.message }, err.status as 400 | 404 | 409);
    }
    throw err;
  }
});

lotsRoutes.patch('/:id', requireRole('admin'), async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = updateLotSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid lot update' }, 400);
  }

  const d1 = c.env.DB;
  const existing = await d1
    .prepare(`SELECT * FROM lots WHERE id = ? LIMIT 1`)
    .bind(id)
    .first<Record<string, unknown>>();
  if (!existing) {
    return c.json({ error: 'Lot not found' }, 404);
  }

  const d = parsed.data;
  if (d.lotNumber && d.lotNumber.toUpperCase() !== String(existing.lot_number).toUpperCase()) {
    const dup = await d1
      .prepare(`SELECT id FROM lots WHERE UPPER(lot_number) = UPPER(?) AND id != ? LIMIT 1`)
      .bind(d.lotNumber, id)
      .first();
    if (dup) {
      return c.json({ error: `Lot number "${d.lotNumber.toUpperCase()}" already exists` }, 409);
    }
  }

  const threshold = d.lowStockThreshold ?? Number(existing.low_stock_threshold);
  const isArchived = (d.status ?? existing.status) === 'archived';
  const nextStatus = computeLotStatus({
    availableQty: Number(existing.available_qty),
    heldQty: Number(existing.held_qty),
    lowStockThreshold: threshold,
    archived: isArchived,
  });

  const now = new Date().toISOString();
  await d1
    .prepare(
      `UPDATE lots
       SET lot_number = ?, thickness_mm = ?, process = ?, length_inches = ?, width_inches = ?,
           slab_count = ?, low_stock_threshold = ?, warehouse_id = ?, rack_location = ?,
           aisle = ?, bay = ?, photographs = ?, videos = ?, arrival_date = ?,
           supplier_name = ?, notes = ?, status = ?, archived_at = ?, updated_at = ?
       WHERE id = ?`,
    )
    .bind(
      (d.lotNumber ?? String(existing.lot_number)).toUpperCase(),
      d.thicknessMm ?? existing.thickness_mm,
      d.process ?? existing.process,
      d.lengthInches !== undefined ? d.lengthInches : existing.length_inches,
      d.widthInches !== undefined ? d.widthInches : existing.width_inches,
      d.slabCount ?? existing.slab_count,
      roundQty(threshold),
      d.warehouseId ?? existing.warehouse_id,
      d.rackLocation ?? existing.rack_location,
      d.aisle ?? existing.aisle,
      (d.bay ?? String(existing.bay)).toUpperCase(),
      d.photographs !== undefined ? JSON.stringify(d.photographs) : existing.photographs,
      d.videos !== undefined ? JSON.stringify(d.videos) : existing.videos,
      d.arrivalDate ?? existing.arrival_date,
      d.supplierName ?? existing.supplier_name,
      d.notes ?? existing.notes,
      nextStatus,
      isArchived ? (existing.archived_at as string | null) ?? now : null,
      now,
      id,
    )
    .run();

  await bumpSyncState(d1, 'LOT_UPDATED', c.env, { lotId: id });
  const updated = await d1.prepare(`SELECT * FROM lots WHERE id = ?`).bind(id).first();
  return c.json({ lot: updated });
});

lotsRoutes.delete('/:id', requireRole('admin'), async (c) => {
  const id = c.req.param('id');
  const d1 = c.env.DB;
  const now = new Date().toISOString();
  const res = await d1
    .prepare(`UPDATE lots SET status = 'archived', archived_at = ?, updated_at = ? WHERE id = ?`)
    .bind(now, now, id)
    .run();
  if (!res.meta.changes) {
    return c.json({ error: 'Lot not found' }, 404);
  }
  await bumpSyncState(d1, 'LOT_ARCHIVED', c.env, { lotId: id });
  return c.json({ ok: true, id, status: 'archived' });
});

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
