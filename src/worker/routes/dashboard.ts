import { Hono } from 'hono';
import { HEATMAP_AISLES, HEATMAP_BAYS, type QuantityUnit } from '@shared/constants';
import { roundQty, type UnitTotals } from '@shared/quantity';
import type { AppEnv } from '../types';
import { requireAuth } from '../lib/auth';

export const dashboardRoutes = new Hono<AppEnv>();

dashboardRoutes.use('*', requireAuth());

function parseRangeDays(range: string | undefined, startDate?: string, endDate?: string) {
  const now = new Date();
  const end = endDate ? new Date(`${endDate}T23:59:59.999Z`) : now;
  let days = 7;
  if (range === '30d') days = 30;
  else if (range === '90d') days = 90;

  const start = startDate
    ? new Date(`${startDate}T00:00:00.000Z`)
    : new Date(end.getTime() - (days - 1) * 24 * 60 * 60 * 1000);

  return {
    startIso: new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate(), 0, 0, 0)).toISOString(),
    endIso: new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate(), 23, 59, 59, 999)).toISOString(),
    startDay: start.toISOString().slice(0, 10),
    endDay: end.toISOString().slice(0, 10),
  };
}

function buildDayBuckets(startDay: string, endDay: string): string[] {
  const days: string[] = [];
  const cur = new Date(`${startDay}T00:00:00.000Z`);
  const end = new Date(`${endDay}T00:00:00.000Z`);
  let guard = 0;
  while (cur <= end && guard < 120) {
    days.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
    guard++;
  }
  return days;
}

dashboardRoutes.get('/', async (c) => {
  const user = c.get('user')!;
  const d1 = c.env.DB;
  const warehouseId = c.req.query('warehouseId');
  const range = c.req.query('range') ?? '7d';
  const startDate = c.req.query('startDate');
  const endDate = c.req.query('endDate');

  const hasWarehouseFilter = Boolean(warehouseId && warehouseId !== 'all');
  const whWhereClause = hasWarehouseFilter ? 'AND l.warehouse_id = ?' : '';
  const whBindings: unknown[] = hasWarehouseFilter ? [warehouseId] : [];

  const { startIso, endIso, startDay, endDay } = parseRangeDays(range, startDate, endDate);

  // 1. KPI Material & Lot counts
  const materialCountRow = await d1
    .prepare(
      hasWarehouseFilter
        ? `SELECT COUNT(DISTINCT m.id) AS total
           FROM materials m
           INNER JOIN lots l ON l.material_id = m.id
           WHERE m.status = 'active' AND l.status != 'archived' AND l.warehouse_id = ?`
        : `SELECT COUNT(*) AS total FROM materials WHERE status = 'active'`,
    )
    .bind(...whBindings)
    .first<{ total: number }>();

  const lotCountsRow = await d1
    .prepare(
      `SELECT
         COUNT(*) AS total_lots,
         SUM(CASE WHEN l.status = 'low_stock' THEN 1 ELSE 0 END) AS low_stock_lots,
         SUM(CASE WHEN l.status = 'out_of_stock' THEN 1 ELSE 0 END) AS out_of_stock_lots,
         SUM(CASE WHEN l.held_qty > 0 THEN 1 ELSE 0 END) AS lots_with_holds
       FROM lots l
       INNER JOIN materials m ON m.id = l.material_id
       WHERE m.status = 'active' AND l.status != 'archived' ${whWhereClause}`,
    )
    .bind(...whBindings)
    .first<{
      total_lots: number;
      low_stock_lots: number;
      out_of_stock_lots: number;
      lots_with_holds: number;
    }>();

  // 2. Unit-separated stock totals (never mix incompatible units!)
  const unitRows = await d1
    .prepare(
      `SELECT
         l.quantity_unit,
         ROUND(SUM(l.available_qty), 4) AS available_qty,
         ROUND(SUM(l.held_qty), 4) AS held_qty,
         ROUND(SUM(l.sold_qty), 4) AS sold_qty
       FROM lots l
       INNER JOIN materials m ON m.id = l.material_id
       WHERE m.status = 'active' AND l.status != 'archived' ${whWhereClause}
       GROUP BY l.quantity_unit`,
    )
    .bind(...whBindings)
    .all<{
      quantity_unit: QuantityUnit;
      available_qty: number;
      held_qty: number;
      sold_qty: number;
    }>();

  const availableByUnit: UnitTotals = {};
  const heldByUnit: UnitTotals = {};
  const soldByUnit: UnitTotals = {};
  for (const r of unitRows.results ?? []) {
    if (r.available_qty > 0) availableByUnit[r.quantity_unit] = roundQty(r.available_qty);
    if (r.held_qty > 0) heldByUnit[r.quantity_unit] = roundQty(r.held_qty);
    if (r.sold_qty > 0) soldByUnit[r.quantity_unit] = roundQty(r.sold_qty);
  }

  const activeHoldsQuery =
    user.role === 'salesman'
      ? await d1
          .prepare(
            `SELECT COUNT(*) AS cnt, ROUND(COALESCE(SUM(remaining_held_qty), 0), 4) AS qty
             FROM lot_holds h
             INNER JOIN lots l ON l.id = h.lot_id
             WHERE h.status IN ('active', 'partially_fulfilled')
               AND h.salesman_id = ?
               ${whWhereClause}`,
          )
          .bind(user.id, ...whBindings)
          .first<{ cnt: number; qty: number }>()
      : await d1
          .prepare(
            `SELECT COUNT(*) AS cnt, ROUND(COALESCE(SUM(remaining_held_qty), 0), 4) AS qty
             FROM lot_holds h
             INNER JOIN lots l ON l.id = h.lot_id
             WHERE h.status IN ('active', 'partially_fulfilled')
               ${whWhereClause}`,
          )
          .bind(...whBindings)
          .first<{ cnt: number; qty: number }>();

  // 3. Movement series (Stock In vs Stock Out vs Net Stock)
  const txDayRows = await d1
    .prepare(
      `SELECT
         SUBSTR(t.created_at, 1, 10) AS day,
         ROUND(SUM(CASE WHEN t.action = 'STOCK_IN' AND t.quantity_unit = 'sq_ft' THEN t.quantity ELSE 0 END), 4) AS stock_in,
         ROUND(SUM(CASE WHEN t.action IN ('SOLD', 'SELL_RESERVED') AND t.quantity_unit = 'sq_ft' THEN t.quantity ELSE 0 END), 4) AS stock_out,
         ROUND(SUM(CASE WHEN t.action = 'HOLD' AND t.quantity_unit = 'sq_ft' THEN t.quantity ELSE 0 END), 4) AS stock_held
       FROM stock_transactions t
       INNER JOIN lots l ON l.id = t.lot_id
       WHERE t.created_at >= ? AND t.created_at <= ? ${whWhereClause}
       GROUP BY SUBSTR(t.created_at, 1, 10)
       ORDER BY day ASC`,
    )
    .bind(startIso, endIso, ...whBindings)
    .all<{ day: string; stock_in: number; stock_out: number; stock_held: number }>();

  const dayMap = new Map<string, { stockIn: number; stockOut: number; stockHeld: number }>();
  for (const r of txDayRows.results ?? []) {
    dayMap.set(r.day, {
      stockIn: roundQty(r.stock_in ?? 0),
      stockOut: roundQty(r.stock_out ?? 0),
      stockHeld: roundQty(r.stock_held ?? 0),
    });
  }

  // Reconstruct net stock trajectory anchored at current sq_ft available stock
  const currentSqFtAvailable = availableByUnit.sq_ft ?? 0;
  const days = buildDayBuckets(startDay, endDay);
  const movementSeries: Array<{
    day: string;
    label: string;
    stockIn: number;
    stockOut: number;
    stockHeld: number;
    netStock: number;
  }> = [];

  // Walk backwards from current stock so netStock accurately reflects today's DB balance
  let runningNet = currentSqFtAvailable;
  const netByDay = new Map<string, number>();
  for (let i = days.length - 1; i >= 0; i--) {
    const day = days[i];
    netByDay.set(day, roundQty(Math.max(0, runningNet)));
    const stats = dayMap.get(day);
    if (stats) {
      runningNet = runningNet - stats.stockIn + stats.stockOut;
    }
  }

  for (const day of days) {
    const stats = dayMap.get(day) ?? { stockIn: 0, stockOut: 0, stockHeld: 0 };
    const dateObj = new Date(`${day}T00:00:00Z`);
    const label = dateObj.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
    movementSeries.push({
      day,
      label,
      stockIn: stats.stockIn,
      stockOut: stats.stockOut,
      stockHeld: stats.stockHeld,
      netStock: netByDay.get(day) ?? currentSqFtAvailable,
    });
  }

  // 4. Category distribution (sq_ft primary + lot count)
  const categoryRows = await d1
    .prepare(
      `SELECT
         m.category,
         COUNT(DISTINCT m.id) AS material_count,
         COUNT(l.id) AS lot_count,
         ROUND(COALESCE(SUM(CASE WHEN l.quantity_unit = 'sq_ft' THEN l.available_qty ELSE 0 END), 0), 4) AS available_sq_ft,
         ROUND(COALESCE(SUM(CASE WHEN l.quantity_unit = 'sq_ft' THEN l.held_qty ELSE 0 END), 0), 4) AS held_sq_ft,
         ROUND(COALESCE(SUM(CASE WHEN l.quantity_unit = 'sq_ft' THEN l.sold_qty ELSE 0 END), 0), 4) AS sold_sq_ft
       FROM materials m
       LEFT JOIN lots l ON l.material_id = m.id AND l.status != 'archived' ${whWhereClause}
       WHERE m.status = 'active'
       GROUP BY m.category
       ORDER BY available_sq_ft DESC`,
    )
    .bind(...whBindings)
    .all<{
      category: string;
      material_count: number;
      lot_count: number;
      available_sq_ft: number;
      held_sq_ft: number;
      sold_sq_ft: number;
    }>();

  // 5. Warehouse overview
  const warehouseRows = await d1
    .prepare(
      `SELECT
         w.id,
         w.code,
         w.name,
         w.city,
         w.capacity_sq_ft,
         COUNT(l.id) AS lot_count,
         ROUND(COALESCE(SUM(CASE WHEN l.quantity_unit = 'sq_ft' THEN l.available_qty ELSE 0 END), 0), 4) AS available_sq_ft,
         ROUND(COALESCE(SUM(CASE WHEN l.quantity_unit = 'sq_ft' THEN l.held_qty ELSE 0 END), 0), 4) AS held_sq_ft,
         ROUND(COALESCE(SUM(CASE WHEN l.quantity_unit = 'sq_ft' THEN l.sold_qty ELSE 0 END), 0), 4) AS sold_sq_ft,
         SUM(CASE WHEN l.status = 'low_stock' THEN 1 ELSE 0 END) AS low_stock_count,
         SUM(CASE WHEN l.status = 'out_of_stock' THEN 1 ELSE 0 END) AS out_of_stock_count
       FROM warehouses w
       LEFT JOIN lots l ON l.warehouse_id = w.id AND l.status != 'archived'
       WHERE w.status = 'active'
       GROUP BY w.id
       ORDER BY available_sq_ft DESC`,
    )
    .all();

  // 6. Heatmap matrix (Aisle 1..5 x Bay A..H)
  const heatmapRows = await d1
    .prepare(
      `SELECT
         l.aisle,
         UPPER(l.bay) AS bay,
         COUNT(*) AS lot_count,
         ROUND(COALESCE(SUM(CASE WHEN l.quantity_unit = 'sq_ft' THEN l.available_qty ELSE 0 END), 0), 4) AS available_sq_ft,
         SUM(CASE WHEN l.status = 'low_stock' THEN 1 ELSE 0 END) AS low_stock_count,
         SUM(CASE WHEN l.status = 'out_of_stock' THEN 1 ELSE 0 END) AS out_of_stock_count,
         MAX(m.name || ' (' || l.lot_number || ')') AS sample_lot
       FROM lots l
       INNER JOIN materials m ON m.id = l.material_id
       WHERE m.status = 'active' AND l.status != 'archived' ${whWhereClause}
       GROUP BY l.aisle, UPPER(l.bay)`,
    )
    .bind(...whBindings)
    .all<{
      aisle: number;
      bay: string;
      lot_count: number;
      available_sq_ft: number;
      low_stock_count: number;
      out_of_stock_count: number;
      sample_lot: string | null;
    }>();

  const heatLookup = new Map<string, (typeof heatmapRows.results)[number]>();
  for (const r of heatmapRows.results ?? []) {
    heatLookup.set(`${r.aisle}-${r.bay}`, r);
  }

  const heatmap = HEATMAP_AISLES.map((aisle) => ({
    aisle,
    bays: HEATMAP_BAYS.map((bay) => {
      const cell = heatLookup.get(`${aisle}-${bay}`);
      if (!cell || cell.lot_count === 0) {
        return {
          aisle,
          bay,
          lotCount: 0,
          availableSqFt: 0,
          health: 'empty' as const,
          badge: null as string | null,
          sampleLot: null as string | null,
        };
      }
      let health: 'in_stock' | 'normal' | 'low_stock' | 'out_of_stock' = 'normal';
      let badge: string | null = null;
      if (cell.available_sq_ft <= 0 || cell.out_of_stock_count === cell.lot_count) {
        health = 'out_of_stock';
        badge = 'O';
      } else if (cell.low_stock_count > 0 || cell.available_sq_ft < 400) {
        health = 'low_stock';
        badge = 'L';
      } else if (cell.available_sq_ft >= 1200) {
        health = 'in_stock';
        badge = 'P';
      } else {
        health = 'normal';
      }
      return {
        aisle,
        bay,
        lotCount: cell.lot_count,
        availableSqFt: roundQty(cell.available_sq_ft),
        health,
        badge,
        sampleLot: cell.sample_lot,
      };
    }),
  }));

  // 7. Low-stock & out-of-stock alerts
  const alertRows = await d1
    .prepare(
      `SELECT
         l.id,
         l.lot_number,
         l.material_id,
         m.name AS material_name,
         m.sku,
         m.category,
         m.primary_image_url,
         l.thickness_mm,
         l.process,
         l.available_qty,
         l.held_qty,
         l.low_stock_threshold,
         l.quantity_unit,
         l.status,
         w.name AS warehouse_name,
         l.rack_location
       FROM lots l
       INNER JOIN materials m ON m.id = l.material_id
       INNER JOIN warehouses w ON w.id = l.warehouse_id
       WHERE m.status = 'active'
         AND l.status IN ('low_stock', 'out_of_stock')
         ${whWhereClause}
       ORDER BY
         CASE WHEN l.status = 'out_of_stock' THEN 0 ELSE 1 END,
         l.available_qty ASC
       LIMIT 12`,
    )
    .bind(...whBindings)
    .all();

  // 8. Top moving materials
  const topMovingRows = await d1
    .prepare(
      `SELECT
         m.id AS material_id,
         m.sku,
         m.name,
         m.category,
         m.color,
         m.primary_image_url,
         ROUND(SUM(t.quantity), 4) AS moved_qty,
         COUNT(t.id) AS tx_count
       FROM stock_transactions t
       INNER JOIN materials m ON m.id = t.material_id
       INNER JOIN lots l ON l.id = t.lot_id
       WHERE t.action IN ('SOLD', 'SELL_RESERVED', 'HOLD')
         AND t.quantity_unit = 'sq_ft'
         AND t.created_at >= ? AND t.created_at <= ?
         ${whWhereClause}
       GROUP BY m.id
       ORDER BY moved_qty DESC
       LIMIT 6`,
    )
    .bind(startIso, endIso, ...whBindings)
    .all();

  // 9. Recent stock transactions (role-scoped!)
  const txUserClause = user.role === 'salesman' ? 'AND t.user_id = ?' : '';
  const txBindings: unknown[] = [...whBindings];
  if (user.role === 'salesman') txBindings.push(user.id);

  const recentTransactionsRows = await d1
    .prepare(
      `SELECT
         t.*,
         l.lot_number,
         m.name AS material_name,
         m.sku,
         w.name AS warehouse_name,
         u.name AS user_name,
         u.role AS user_role
       FROM stock_transactions t
       INNER JOIN lots l ON l.id = t.lot_id
       INNER JOIN materials m ON m.id = t.material_id
       INNER JOIN warehouses w ON w.id = t.warehouse_id
       INNER JOIN users u ON u.id = t.user_id
       WHERE 1=1 ${whWhereClause} ${txUserClause}
       ORDER BY t.created_at DESC
       LIMIT 10`,
    )
    .bind(...txBindings)
    .all();

  // 10. Recently added materials
  const recentMaterialsRows = await d1
    .prepare(
      `SELECT
         m.id,
         m.sku,
         m.name,
         m.category,
         m.color,
         m.origin,
         m.primary_image_url,
         m.created_at,
         COUNT(l.id) AS lot_count,
         ROUND(COALESCE(SUM(CASE WHEN l.quantity_unit = 'sq_ft' THEN l.available_qty ELSE 0 END), 0), 4) AS available_sq_ft
       FROM materials m
       LEFT JOIN lots l ON l.material_id = m.id AND l.status != 'archived'
       WHERE m.status = 'active'
       GROUP BY m.id
       ORDER BY m.created_at DESC
       LIMIT 6`,
    )
    .all();

  const syncRow = await d1
    .prepare(`SELECT version, updated_at FROM sync_state WHERE id = 1`)
    .first<{ version: number; updated_at: string }>();

  return c.json({
    kpis: {
      totalMaterials: materialCountRow?.total ?? 0,
      totalLots: lotCountsRow?.total_lots ?? 0,
      lowStockLots: lotCountsRow?.low_stock_lots ?? 0,
      outOfStockLots: lotCountsRow?.out_of_stock_lots ?? 0,
      lotsWithHolds: lotCountsRow?.lots_with_holds ?? 0,
      activeHoldsCount: activeHoldsQuery?.cnt ?? 0,
      availableByUnit,
      heldByUnit,
      soldByUnit,
    },
    movementSeries,
    categoryDistribution: categoryRows.results ?? [],
    warehouseOverview: warehouseRows.results ?? [],
    heatmap,
    alerts: alertRows.results ?? [],
    topMovingMaterials: topMovingRows.results ?? [],
    recentTransactions: recentTransactionsRows.results ?? [],
    recentlyAddedMaterials: recentMaterialsRows.results ?? [],
    dateRange: { range, startDay, endDay },
    sync: syncRow ?? { version: 1, updated_at: new Date().toISOString() },
  });
});
