import { Hono } from 'hono';
import type { AppEnv } from '../types';
import { requireRole } from '../lib/auth';

export const reportsRoutes = new Hono<AppEnv>();

reportsRoutes.use('*', requireRole('admin'));

reportsRoutes.get('/overview', async (c) => {
  const d1 = c.env.DB;
  const days = Math.min(180, Math.max(7, Number.parseInt(c.req.query('days') ?? '30', 10) || 30));
  const startIso = new Date(Date.now() - (days - 1) * 24 * 60 * 60 * 1000).toISOString();

  const movementByAction = await d1
    .prepare(
      `SELECT
         SUBSTR(created_at, 1, 10) AS day,
         ROUND(SUM(CASE WHEN action = 'STOCK_IN' AND quantity_unit = 'sq_ft' THEN quantity ELSE 0 END), 4) AS stock_in,
         ROUND(SUM(CASE WHEN action = 'HOLD' AND quantity_unit = 'sq_ft' THEN quantity ELSE 0 END), 4) AS hold_qty,
         ROUND(SUM(CASE WHEN action = 'RELEASE' AND quantity_unit = 'sq_ft' THEN quantity ELSE 0 END), 4) AS release_qty,
         ROUND(SUM(CASE WHEN action IN ('SOLD', 'SELL_RESERVED') AND quantity_unit = 'sq_ft' THEN quantity ELSE 0 END), 4) AS sold_qty
       FROM stock_transactions
       WHERE created_at >= ?
       GROUP BY SUBSTR(created_at, 1, 10)
       ORDER BY day ASC`,
    )
    .bind(startIso)
    .all();

  const categoryBreakdown = await d1
    .prepare(
      `SELECT
         m.category,
         COUNT(DISTINCT m.id) AS materials_count,
         COUNT(l.id) AS lots_count,
         ROUND(COALESCE(SUM(CASE WHEN l.quantity_unit = 'sq_ft' THEN l.available_qty ELSE 0 END), 0), 4) AS available_sq_ft,
         ROUND(COALESCE(SUM(CASE WHEN l.quantity_unit = 'sq_ft' THEN l.held_qty ELSE 0 END), 0), 4) AS held_sq_ft,
         ROUND(COALESCE(SUM(CASE WHEN l.quantity_unit = 'sq_ft' THEN l.sold_qty ELSE 0 END), 0), 4) AS sold_sq_ft
       FROM materials m
       LEFT JOIN lots l ON l.material_id = m.id AND l.status != 'archived'
       WHERE m.status = 'active'
       GROUP BY m.category
       ORDER BY available_sq_ft DESC`,
    )
    .all();

  const finishBreakdown = await d1
    .prepare(
      `SELECT
         l.process,
         l.thickness_mm,
         COUNT(*) AS lots_count,
         ROUND(COALESCE(SUM(CASE WHEN l.quantity_unit = 'sq_ft' THEN l.available_qty ELSE 0 END), 0), 4) AS available_sq_ft
       FROM lots l
       INNER JOIN materials m ON m.id = l.material_id
       WHERE m.status = 'active' AND l.status != 'archived'
       GROUP BY l.process, l.thickness_mm
       ORDER BY available_sq_ft DESC
       LIMIT 20`,
    )
    .all();

  const salesmanPerformance = await d1
    .prepare(
      `SELECT
         u.id,
         u.name,
         u.email,
         u.role,
         COUNT(CASE WHEN t.action = 'HOLD' THEN 1 END) AS holds_count,
         ROUND(COALESCE(SUM(CASE WHEN t.action = 'HOLD' AND t.quantity_unit = 'sq_ft' THEN t.quantity ELSE 0 END), 0), 4) AS held_sq_ft,
         COUNT(CASE WHEN t.action IN ('SOLD', 'SELL_RESERVED') THEN 1 END) AS sales_count,
         ROUND(COALESCE(SUM(CASE WHEN t.action IN ('SOLD', 'SELL_RESERVED') AND t.quantity_unit = 'sq_ft' THEN t.quantity ELSE 0 END), 0), 4) AS sold_sq_ft
       FROM users u
       LEFT JOIN stock_transactions t ON t.user_id = u.id AND t.created_at >= ?
       GROUP BY u.id
       ORDER BY sold_sq_ft DESC, holds_count DESC`,
    )
    .bind(startIso)
    .all();

  const agingLots = await d1
    .prepare(
      `SELECT
         l.id, l.lot_number, l.thickness_mm, l.process, l.available_qty, l.quantity_unit,
         l.arrival_date, l.rack_location,
         m.name AS material_name, m.sku AS material_sku, m.category,
         w.name AS warehouse_name
       FROM lots l
       INNER JOIN materials m ON m.id = l.material_id
       INNER JOIN warehouses w ON w.id = l.warehouse_id
       WHERE m.status = 'active' AND l.status IN ('available', 'low_stock') AND l.available_qty > 0
       ORDER BY l.arrival_date ASC
       LIMIT 25`,
    )
    .all();

  return c.json({
    days,
    movementByAction: movementByAction.results ?? [],
    categoryBreakdown: categoryBreakdown.results ?? [],
    finishBreakdown: finishBreakdown.results ?? [],
    salesmanPerformance: salesmanPerformance.results ?? [],
    agingLots: agingLots.results ?? [],
  });
});
