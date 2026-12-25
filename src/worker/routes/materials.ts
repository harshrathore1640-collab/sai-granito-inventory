import { Hono } from 'hono';
import { createMaterialSchema, updateMaterialSchema } from '@shared/schemas';
import { roundQty, type UnitTotals } from '@shared/quantity';
import type { QuantityUnit } from '@shared/constants';
import type { AppEnv } from '../types';
import { requireAuth, requireRole } from '../lib/auth';
import { generateId } from '../lib/crypto';
import { bumpSyncState } from '../lib/sync';

export const materialsRoutes = new Hono<AppEnv>();

materialsRoutes.use('*', requireAuth());

materialsRoutes.get('/', async (c) => {
  const d1 = c.env.DB;
  const search = (c.req.query('search') ?? '').trim();
  const category = (c.req.query('category') ?? '').trim();
  const color = (c.req.query('color') ?? '').trim();
  const stockStatus = (c.req.query('stockStatus') ?? '').trim();
  const includeArchived = c.req.query('includeArchived') === 'true';
  const sort = c.req.query('sort') ?? 'name_asc';
  const page = Math.max(1, Number.parseInt(c.req.query('page') ?? '1', 10) || 1);
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(c.req.query('pageSize') ?? '24', 10) || 24));
  const offset = (page - 1) * pageSize;

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (stockStatus === 'archived') {
    conditions.push(`m.status = 'archived'`);
  } else if (!includeArchived) {
    conditions.push(`m.status = 'active'`);
  }

  if (category && category !== 'all') {
    conditions.push(`m.category = ?`);
    params.push(category);
  }

  if (color && color !== 'all') {
    conditions.push(`m.color = ?`);
    params.push(color);
  }

  if (search) {
    const like = `%${search}%`;
    conditions.push(
      `(m.name LIKE ? OR m.sku LIKE ? OR m.origin LIKE ? OR m.color LIKE ? OR EXISTS (
        SELECT 1 FROM lots lx WHERE lx.material_id = m.id AND lx.status != 'archived' AND (lx.lot_number LIKE ? OR lx.process LIKE ?)
      ))`,
    );
    params.push(like, like, like, like, like, like);
  }

  let havingClause = '';
  if (stockStatus === 'in_stock') {
    havingClause = `HAVING COALESCE(SUM(CASE WHEN l.status != 'archived' THEN l.available_qty ELSE 0 END), 0) > 0`;
  } else if (stockStatus === 'low_stock') {
    havingClause = `HAVING SUM(CASE WHEN l.status = 'low_stock' THEN 1 ELSE 0 END) > 0`;
  } else if (stockStatus === 'out_of_stock') {
    havingClause = `HAVING COUNT(CASE WHEN l.status != 'archived' THEN 1 END) > 0 AND COALESCE(SUM(CASE WHEN l.status != 'archived' THEN l.available_qty ELSE 0 END), 0) <= 0`;
  } else if (stockStatus === 'has_holds') {
    havingClause = `HAVING COALESCE(SUM(CASE WHEN l.status != 'archived' THEN l.held_qty ELSE 0 END), 0) > 0`;
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const orderMap: Record<string, string> = {
    name_asc: 'm.name ASC',
    name_desc: 'm.name DESC',
    sku_asc: 'm.sku ASC',
    newest: 'm.created_at DESC',
    qty_desc: 'available_sq_ft DESC, m.name ASC',
    qty_asc: 'available_sq_ft ASC, m.name ASC',
    lots_desc: 'lot_count DESC, m.name ASC',
  };
  const orderBy = orderMap[sort] ?? 'm.name ASC';

  const countRow = await d1
    .prepare(
      `SELECT COUNT(*) AS total FROM (
         SELECT m.id
         FROM materials m
         LEFT JOIN lots l ON l.material_id = m.id AND l.status != 'archived'
         ${whereSql}
         GROUP BY m.id
         ${havingClause}
       )`,
    )
    .bind(...params)
    .first<{ total: number }>();

  const rows = await d1
    .prepare(
      `SELECT
         m.*,
         COUNT(l.id) AS lot_count,
         ROUND(COALESCE(SUM(CASE WHEN l.quantity_unit = 'sq_ft' THEN l.available_qty ELSE 0 END), 0), 4) AS available_sq_ft,
         ROUND(COALESCE(SUM(CASE WHEN l.quantity_unit = 'sq_ft' THEN l.held_qty ELSE 0 END), 0), 4) AS held_sq_ft,
         ROUND(COALESCE(SUM(CASE WHEN l.quantity_unit = 'sq_ft' THEN l.sold_qty ELSE 0 END), 0), 4) AS sold_sq_ft,
         SUM(CASE WHEN l.status = 'low_stock' THEN 1 ELSE 0 END) AS low_stock_lots,
         SUM(CASE WHEN l.status = 'out_of_stock' THEN 1 ELSE 0 END) AS out_of_stock_lots
       FROM materials m
       LEFT JOIN lots l ON l.material_id = m.id AND l.status != 'archived'
       ${whereSql}
       GROUP BY m.id
       ${havingClause}
       ORDER BY ${orderBy}
       LIMIT ? OFFSET ?`,
    )
    .bind(...params, pageSize, offset)
    .all<Record<string, unknown>>();

  const items = rows.results ?? [];
  const materialIds = items.map((m) => String(m.id));

  // Fetch lots for the returned page so search/table/grid can immediately display multi-lot details
  const lotsByMaterial = new Map<string, Array<Record<string, unknown>>>();
  const unitTotalsByMaterial = new Map<
    string,
    { available: UnitTotals; held: UnitTotals; sold: UnitTotals }
  >();

  if (materialIds.length > 0) {
    const placeholders = materialIds.map(() => '?').join(', ');
    const lotRows = await d1
      .prepare(
        `SELECT
           l.id, l.lot_number, l.material_id, l.thickness_mm, l.process,
           l.length_inches, l.width_inches, l.slab_count, l.quantity_unit,
           l.available_qty, l.held_qty, l.sold_qty, l.low_stock_threshold,
           l.warehouse_id, w.name AS warehouse_name, w.code AS warehouse_code,
           l.rack_location, l.status, l.photographs, l.arrival_date
         FROM lots l
         INNER JOIN warehouses w ON w.id = l.warehouse_id
         WHERE l.material_id IN (${placeholders}) AND l.status != 'archived'
         ORDER BY l.lot_number ASC`,
      )
      .bind(...materialIds)
      .all<Record<string, unknown>>();

    for (const lot of lotRows.results ?? []) {
      const mId = String(lot.material_id);
      const list = lotsByMaterial.get(mId) ?? [];
      list.push({
        ...lot,
        photographs: safeJsonParse(lot.photographs, []),
      });
      lotsByMaterial.set(mId, list);

      const unit = lot.quantity_unit as QuantityUnit;
      const totals = unitTotalsByMaterial.get(mId) ?? {
        available: {},
        held: {},
        sold: {},
      };
      const avail = Number(lot.available_qty) || 0;
      const held = Number(lot.held_qty) || 0;
      const sold = Number(lot.sold_qty) || 0;
      if (avail > 0) totals.available[unit] = roundQty((totals.available[unit] ?? 0) + avail);
      if (held > 0) totals.held[unit] = roundQty((totals.held[unit] ?? 0) + held);
      if (sold > 0) totals.sold[unit] = roundQty((totals.sold[unit] ?? 0) + sold);
      unitTotalsByMaterial.set(mId, totals);
    }
  }

  const enriched = items.map((m) => {
    const id = String(m.id);
    const totals = unitTotalsByMaterial.get(id) ?? { available: {}, held: {}, sold: {} };
    return {
      ...m,
      additionalImages: safeJsonParse(m.additional_images, []),
      videos: safeJsonParse(m.videos, []),
      lots: lotsByMaterial.get(id) ?? [],
      availableByUnit: totals.available,
      heldByUnit: totals.held,
      soldByUnit: totals.sold,
    };
  });

  const total = countRow?.total ?? 0;
  return c.json({
    items: enriched,
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  });
});

materialsRoutes.get('/:id', async (c) => {
  const user = c.get('user')!;
  const d1 = c.env.DB;
  const id = c.req.param('id');

  const material = await d1
    .prepare(`SELECT * FROM materials WHERE id = ? LIMIT 1`)
    .bind(id)
    .first<Record<string, unknown>>();

  if (!material) {
    return c.json({ error: 'Material not found' }, 404);
  }

  const lotRows = await d1
    .prepare(
      `SELECT l.*, w.name AS warehouse_name, w.code AS warehouse_code, w.city AS warehouse_city
       FROM lots l
       INNER JOIN warehouses w ON w.id = l.warehouse_id
       WHERE l.material_id = ? AND l.status != 'archived'
       ORDER BY l.lot_number ASC`,
    )
    .bind(id)
    .all<Record<string, unknown>>();

  const availableByUnit: UnitTotals = {};
  const heldByUnit: UnitTotals = {};
  const soldByUnit: UnitTotals = {};

  const lots = (lotRows.results ?? []).map((l) => {
    const unit = l.quantity_unit as QuantityUnit;
    const avail = Number(l.available_qty) || 0;
    const held = Number(l.held_qty) || 0;
    const sold = Number(l.sold_qty) || 0;
    if (avail > 0) availableByUnit[unit] = roundQty((availableByUnit[unit] ?? 0) + avail);
    if (held > 0) heldByUnit[unit] = roundQty((heldByUnit[unit] ?? 0) + held);
    if (sold > 0) soldByUnit[unit] = roundQty((soldByUnit[unit] ?? 0) + sold);
    return {
      ...l,
      photographs: safeJsonParse(l.photographs, []),
      videos: safeJsonParse(l.videos, []),
    };
  });

  const holdSql =
    user.role === 'salesman'
      ? `SELECT h.*, l.lot_number, u.name AS salesman_name
         FROM lot_holds h
         INNER JOIN lots l ON l.id = h.lot_id
         INNER JOIN users u ON u.id = h.salesman_id
         WHERE h.material_id = ? AND h.status IN ('active', 'partially_fulfilled') AND h.salesman_id = ?
         ORDER BY h.created_at DESC`
      : `SELECT h.*, l.lot_number, u.name AS salesman_name
         FROM lot_holds h
         INNER JOIN lots l ON l.id = h.lot_id
         INNER JOIN users u ON u.id = h.salesman_id
         WHERE h.material_id = ? AND h.status IN ('active', 'partially_fulfilled')
         ORDER BY h.created_at DESC`;

  const holdRows = await d1
    .prepare(holdSql)
    .bind(...(user.role === 'salesman' ? [id, user.id] : [id]))
    .all();

  const txSql =
    user.role === 'salesman'
      ? `SELECT t.*, l.lot_number, u.name AS user_name, w.name AS warehouse_name
         FROM stock_transactions t
         INNER JOIN lots l ON l.id = t.lot_id
         INNER JOIN users u ON u.id = t.user_id
         INNER JOIN warehouses w ON w.id = t.warehouse_id
         WHERE t.material_id = ? AND t.user_id = ?
         ORDER BY t.created_at DESC
         LIMIT 25`
      : `SELECT t.*, l.lot_number, u.name AS user_name, w.name AS warehouse_name
         FROM stock_transactions t
         INNER JOIN lots l ON l.id = t.lot_id
         INNER JOIN users u ON u.id = t.user_id
         INNER JOIN warehouses w ON w.id = t.warehouse_id
         WHERE t.material_id = ?
         ORDER BY t.created_at DESC
         LIMIT 25`;

  const txRows = await d1
    .prepare(txSql)
    .bind(...(user.role === 'salesman' ? [id, user.id] : [id]))
    .all();

  return c.json({
    material: {
      ...material,
      additionalImages: safeJsonParse(material.additional_images, []),
      videos: safeJsonParse(material.videos, []),
    },
    lots,
    activeHolds: holdRows.results ?? [],
    recentTransactions: txRows.results ?? [],
    summary: {
      lotCount: lots.length,
      availableByUnit,
      heldByUnit,
      soldByUnit,
    },
  });
});

materialsRoutes.post('/', requireRole('admin'), async (c) => {
  const user = c.get('user')!;
  const body = await c.req.json().catch(() => null);
  const parsed = createMaterialSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid material payload' }, 400);
  }

  const d1 = c.env.DB;
  const dup = await d1
    .prepare(`SELECT id FROM materials WHERE UPPER(sku) = UPPER(?) LIMIT 1`)
    .bind(parsed.data.sku)
    .first();
  if (dup) {
    return c.json({ error: `SKU "${parsed.data.sku.toUpperCase()}" already exists` }, 409);
  }

  const id = generateId('mat');
  const now = new Date().toISOString();
  const data = parsed.data;

  await d1
    .prepare(
      `INSERT INTO materials (
        id, sku, name, category, color, origin, description,
        primary_image_url, additional_images, videos, reorder_level, default_unit,
        status, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
    )
    .bind(
      id,
      data.sku.toUpperCase(),
      data.name,
      data.category,
      data.color,
      data.origin,
      data.description ?? '',
      data.primaryImageUrl ?? null,
      JSON.stringify(data.additionalImages ?? []),
      JSON.stringify(data.videos ?? []),
      data.reorderLevel ?? 250,
      data.defaultUnit ?? 'sq_ft',
      user.id,
      now,
      now,
    )
    .run();

  await bumpSyncState(d1, 'MATERIAL_CREATED', c.env, {
    materialId: id,
    actorName: user.name,
    summary: `Created material ${data.name}`,
  });
  const created = await d1.prepare(`SELECT * FROM materials WHERE id = ?`).bind(id).first();
  return c.json({ material: created }, 201);
});

materialsRoutes.patch('/:id', requireRole('admin'), async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = updateMaterialSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid material update' }, 400);
  }

  const d1 = c.env.DB;
  const existing = await d1
    .prepare(`SELECT * FROM materials WHERE id = ? LIMIT 1`)
    .bind(id)
    .first<Record<string, unknown>>();
  if (!existing) {
    return c.json({ error: 'Material not found' }, 404);
  }

  const d = parsed.data;
  if (d.sku && d.sku.toUpperCase() !== String(existing.sku).toUpperCase()) {
    const dup = await d1
      .prepare(`SELECT id FROM materials WHERE UPPER(sku) = UPPER(?) AND id != ? LIMIT 1`)
      .bind(d.sku, id)
      .first();
    if (dup) {
      return c.json({ error: `SKU "${d.sku.toUpperCase()}" already exists` }, 409);
    }
  }

  const now = new Date().toISOString();
  const nextStatus = d.status ?? (existing.status as string);
  const archivedAt =
    nextStatus === 'archived'
      ? (existing.archived_at as string | null) ?? now
      : null;

  await d1
    .prepare(
      `UPDATE materials
       SET sku = ?, name = ?, category = ?, color = ?, origin = ?, description = ?,
           primary_image_url = ?, additional_images = ?, videos = ?,
           reorder_level = ?, default_unit = ?, status = ?, archived_at = ?, updated_at = ?
       WHERE id = ?`,
    )
    .bind(
      (d.sku ?? String(existing.sku)).toUpperCase(),
      d.name ?? existing.name,
      d.category ?? existing.category,
      d.color ?? existing.color,
      d.origin ?? existing.origin,
      d.description ?? existing.description,
      d.primaryImageUrl !== undefined ? d.primaryImageUrl : existing.primary_image_url,
      d.additionalImages !== undefined
        ? JSON.stringify(d.additionalImages)
        : existing.additional_images,
      d.videos !== undefined ? JSON.stringify(d.videos) : existing.videos,
      d.reorderLevel ?? existing.reorder_level,
      d.defaultUnit ?? existing.default_unit,
      nextStatus,
      archivedAt,
      now,
      id,
    )
    .run();

  await bumpSyncState(d1, 'MATERIAL_UPDATED', c.env, { materialId: id });
  const updated = await d1.prepare(`SELECT * FROM materials WHERE id = ?`).bind(id).first();
  return c.json({ material: updated });
});

materialsRoutes.delete('/:id', requireRole('admin'), async (c) => {
  const id = c.req.param('id');
  const d1 = c.env.DB;
  const existing = await d1.prepare(`SELECT id FROM materials WHERE id = ?`).bind(id).first();
  if (!existing) {
    return c.json({ error: 'Material not found' }, 404);
  }

  const now = new Date().toISOString();
  await d1
    .prepare(`UPDATE materials SET status = 'archived', archived_at = ?, updated_at = ? WHERE id = ?`)
    .bind(now, now, id)
    .run();

  await bumpSyncState(d1, 'MATERIAL_ARCHIVED', c.env, { materialId: id });
  return c.json({ ok: true, id, status: 'archived' });
});

materialsRoutes.post('/:id/restore', requireRole('admin'), async (c) => {
  const id = c.req.param('id');
  const d1 = c.env.DB;
  const now = new Date().toISOString();
  const res = await d1
    .prepare(`UPDATE materials SET status = 'active', archived_at = NULL, updated_at = ? WHERE id = ?`)
    .bind(now, id)
    .run();

  if (!res.meta.changes) {
    return c.json({ error: 'Material not found' }, 404);
  }
  await bumpSyncState(d1, 'MATERIAL_RESTORED', c.env, { materialId: id });
  return c.json({ ok: true, id, status: 'active' });
});

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
