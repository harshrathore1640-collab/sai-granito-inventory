import { Hono } from 'hono';
import { createWarehouseSchema, updateWarehouseSchema } from '@shared/schemas';
import { HEATMAP_AISLES, HEATMAP_BAYS } from '@shared/constants';
import { roundQty } from '@shared/quantity';
import type { AppEnv } from '../types';
import { requireAuth, requireRole } from '../lib/auth';
import { generateId } from '../lib/crypto';
import { bumpSyncState } from '../lib/sync';

export const warehousesRoutes = new Hono<AppEnv>();

warehousesRoutes.use('*', requireAuth());

warehousesRoutes.get('/', async (c) => {
  const d1 = c.env.DB;
  const rows = await d1
    .prepare(
      `SELECT
         w.*,
         COUNT(l.id) AS lot_count,
         COUNT(DISTINCT l.material_id) AS material_count,
         ROUND(COALESCE(SUM(CASE WHEN l.quantity_unit = 'sq_ft' THEN l.available_qty ELSE 0 END), 0), 4) AS available_sq_ft,
         ROUND(COALESCE(SUM(CASE WHEN l.quantity_unit = 'sq_ft' THEN l.held_qty ELSE 0 END), 0), 4) AS held_sq_ft,
         ROUND(COALESCE(SUM(CASE WHEN l.quantity_unit = 'sq_ft' THEN l.sold_qty ELSE 0 END), 0), 4) AS sold_sq_ft,
         SUM(CASE WHEN l.status = 'low_stock' THEN 1 ELSE 0 END) AS low_stock_count,
         SUM(CASE WHEN l.status = 'out_of_stock' THEN 1 ELSE 0 END) AS out_of_stock_count
       FROM warehouses w
       LEFT JOIN lots l ON l.warehouse_id = w.id AND l.status != 'archived'
       GROUP BY w.id
       ORDER BY w.name ASC`,
    )
    .all();

  return c.json({ items: rows.results ?? [] });
});

warehousesRoutes.get('/:id', async (c) => {
  const d1 = c.env.DB;
  const id = c.req.param('id');

  const warehouse = await d1
    .prepare(`SELECT * FROM warehouses WHERE id = ? LIMIT 1`)
    .bind(id)
    .first<Record<string, unknown>>();
  if (!warehouse) {
    return c.json({ error: 'Warehouse not found' }, 404);
  }

  const rackRows = await d1
    .prepare(
      `SELECT
         l.aisle,
         UPPER(l.bay) AS bay,
         COUNT(*) AS lot_count,
         ROUND(COALESCE(SUM(CASE WHEN l.quantity_unit = 'sq_ft' THEN l.available_qty ELSE 0 END), 0), 4) AS available_sq_ft,
         SUM(CASE WHEN l.status = 'low_stock' THEN 1 ELSE 0 END) AS low_stock_count,
         SUM(CASE WHEN l.status = 'out_of_stock' THEN 1 ELSE 0 END) AS out_of_stock_count
       FROM lots l
       WHERE l.warehouse_id = ? AND l.status != 'archived'
       GROUP BY l.aisle, UPPER(l.bay)`,
    )
    .bind(id)
    .all<{
      aisle: number;
      bay: string;
      lot_count: number;
      available_sq_ft: number;
      low_stock_count: number;
      out_of_stock_count: number;
    }>();

  const lookup = new Map<string, (typeof rackRows.results)[number]>();
  for (const r of rackRows.results ?? []) {
    lookup.set(`${r.aisle}-${r.bay}`, r);
  }

  const heatmap = HEATMAP_AISLES.map((aisle) => ({
    aisle,
    bays: HEATMAP_BAYS.map((bay) => {
      const cell = lookup.get(`${aisle}-${bay}`);
      if (!cell || cell.lot_count === 0) {
        return { aisle, bay, lotCount: 0, availableSqFt: 0, health: 'empty' as const };
      }
      let health: 'in_stock' | 'normal' | 'low_stock' | 'out_of_stock' = 'normal';
      if (cell.available_sq_ft <= 0 || cell.out_of_stock_count === cell.lot_count) {
        health = 'out_of_stock';
      } else if (cell.low_stock_count > 0 || cell.available_sq_ft < 400) {
        health = 'low_stock';
      } else if (cell.available_sq_ft >= 1200) {
        health = 'in_stock';
      }
      return {
        aisle,
        bay,
        lotCount: cell.lot_count,
        availableSqFt: roundQty(cell.available_sq_ft),
        health,
      };
    }),
  }));

  const lots = await d1
    .prepare(
      `SELECT l.*, m.name AS material_name, m.sku AS material_sku, m.category AS material_category
       FROM lots l
       INNER JOIN materials m ON m.id = l.material_id
       WHERE l.warehouse_id = ? AND l.status != 'archived'
       ORDER BY l.aisle ASC, l.bay ASC, l.lot_number ASC
       LIMIT 100`,
    )
    .bind(id)
    .all();

  return c.json({
    warehouse,
    heatmap,
    lots: lots.results ?? [],
  });
});

warehousesRoutes.post('/', requireRole('admin'), async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createWarehouseSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid warehouse data' }, 400);
  }

  const d1 = c.env.DB;
  const dup = await d1
    .prepare(`SELECT id FROM warehouses WHERE UPPER(code) = UPPER(?) LIMIT 1`)
    .bind(parsed.data.code)
    .first();
  if (dup) {
    return c.json({ error: `Warehouse code "${parsed.data.code.toUpperCase()}" already exists` }, 409);
  }

  const id = generateId('wh');
  const now = new Date().toISOString();
  const d = parsed.data;
  await d1
    .prepare(
      `INSERT INTO warehouses (
        id, code, name, city, address, manager_name, phone,
        aisle_count, rack_count, capacity_sq_ft, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
    )
    .bind(
      id,
      d.code.toUpperCase(),
      d.name,
      d.city,
      d.address ?? '',
      d.managerName ?? '',
      d.phone ?? '',
      d.aisleCount ?? 5,
      d.rackCount ?? 8,
      d.capacitySqFt ?? 100000,
      now,
      now,
    )
    .run();

  await bumpSyncState(d1, 'WAREHOUSE_CREATED', c.env);
  const created = await d1.prepare(`SELECT * FROM warehouses WHERE id = ?`).bind(id).first();
  return c.json({ warehouse: created }, 201);
});

warehousesRoutes.patch('/:id', requireRole('admin'), async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = updateWarehouseSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid warehouse update' }, 400);
  }

  const d1 = c.env.DB;
  const existing = await d1
    .prepare(`SELECT * FROM warehouses WHERE id = ? LIMIT 1`)
    .bind(id)
    .first<Record<string, unknown>>();
  if (!existing) {
    return c.json({ error: 'Warehouse not found' }, 404);
  }

  const d = parsed.data;
  const now = new Date().toISOString();
  await d1
    .prepare(
      `UPDATE warehouses
       SET code = ?, name = ?, city = ?, address = ?, manager_name = ?, phone = ?,
           aisle_count = ?, rack_count = ?, capacity_sq_ft = ?, status = ?, updated_at = ?
       WHERE id = ?`,
    )
    .bind(
      (d.code ?? String(existing.code)).toUpperCase(),
      d.name ?? existing.name,
      d.city ?? existing.city,
      d.address ?? existing.address,
      d.managerName ?? existing.manager_name,
      d.phone ?? existing.phone,
      d.aisleCount ?? existing.aisle_count,
      d.rackCount ?? existing.rack_count,
      d.capacitySqFt ?? existing.capacity_sq_ft,
      d.status ?? existing.status,
      now,
      id,
    )
    .run();

  await bumpSyncState(d1, 'WAREHOUSE_UPDATED', c.env);
  const updated = await d1.prepare(`SELECT * FROM warehouses WHERE id = ?`).bind(id).first();
  return c.json({ warehouse: updated });
});
