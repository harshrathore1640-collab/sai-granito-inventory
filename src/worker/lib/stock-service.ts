import {
  addQty,
  assertPositiveQty,
  computeLotStatus,
  gteQty,
  roundQty,
  subQty,
} from '@shared/quantity';
import type {
  stockHoldSchema,
  stockInExistingSchema,
  stockInNewLotSchema,
  stockReleaseSchema,
  stockSellReservedSchema,
  stockSoldSchema,
} from '@shared/schemas';
import type { z } from 'zod';
import type { AuthUser } from '../types';
import { generateId } from './crypto';
import { createNotification } from './sync';

export class StockOperationError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = 'StockOperationError';
  }
}

interface LotRow {
  id: string;
  lot_number: string;
  material_id: string;
  material_name: string;
  material_status: string;
  warehouse_id: string;
  quantity_unit: 'sq_ft' | 'sq_m' | 'slabs' | 'blocks';
  initial_qty: number;
  available_qty: number;
  held_qty: number;
  sold_qty: number;
  low_stock_threshold: number;
  slab_count: number;
  status: string;
}

interface HoldRow {
  id: string;
  lot_id: string;
  material_id: string;
  salesman_id: string;
  customer_name: string;
  remaining_held_qty: number;
  converted_sold_qty: number;
  released_qty: number;
  quantity_unit: 'sq_ft' | 'sq_m' | 'slabs' | 'blocks';
  status: string;
}

async function getLotForMutation(d1: D1Database, lotId: string): Promise<LotRow> {
  const row = await d1
    .prepare(
      `SELECT l.*, m.name AS material_name, m.status AS material_status
       FROM lots l
       INNER JOIN materials m ON m.id = l.material_id
       WHERE l.id = ?
       LIMIT 1`,
    )
    .bind(lotId)
    .first<LotRow>();

  if (!row) {
    throw new StockOperationError(404, 'Lot not found');
  }
  if (row.status === 'archived' || row.material_status === 'archived') {
    throw new StockOperationError(400, 'Cannot perform stock operations on an archived lot or material');
  }
  return row;
}

async function getHoldForMutation(d1: D1Database, holdId: string): Promise<HoldRow> {
  const row = await d1
    .prepare(`SELECT * FROM lot_holds WHERE id = ? LIMIT 1`)
    .bind(holdId)
    .first<HoldRow>();

  if (!row) {
    throw new StockOperationError(404, 'Reservation hold not found');
  }
  if (row.status === 'released' || row.status === 'sold' || row.remaining_held_qty <= 0) {
    throw new StockOperationError(400, 'This reservation hold is already closed');
  }
  return row;
}

function buildLotStatusSqlExpr(availExpr: string, heldExpr: string): string {
  return `CASE
    WHEN (${availExpr}) <= 0 AND (${heldExpr}) <= 0 THEN 'out_of_stock'
    WHEN (${availExpr}) <= 0 AND (${heldExpr}) > 0 THEN 'held'
    WHEN (${availExpr}) <= low_stock_threshold THEN 'low_stock'
    ELSE 'available'
  END`;
}

function syncBumpStmt(d1: D1Database, action: string, now: string) {
  return d1
    .prepare(
      `INSERT INTO sync_state (id, version, last_action, updated_at)
       VALUES (1, 1, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         version = sync_state.version + 1,
         last_action = excluded.last_action,
         updated_at = excluded.updated_at`,
    )
    .bind(action, now);
}

async function maybeEmitLowStockAlert(d1: D1Database, lot: LotRow) {
  const updated = await d1
    .prepare(`SELECT available_qty, held_qty, status, low_stock_threshold FROM lots WHERE id = ?`)
    .bind(lot.id)
    .first<{ available_qty: number; held_qty: number; status: string; low_stock_threshold: number }>();
  if (!updated) return;

  if (updated.status === 'out_of_stock') {
    await createNotification(d1, {
      targetRole: 'all',
      type: 'out_of_stock',
      title: `Out of Stock: ${lot.lot_number}`,
      message: `${lot.material_name} (${lot.lot_number}) now has 0 ${lot.quantity_unit.replace('_', ' ')} available.`,
      entityType: 'lot',
      entityId: lot.id,
    });
  } else if (updated.status === 'low_stock') {
    await createNotification(d1, {
      targetRole: 'all',
      type: 'low_stock',
      title: `Low Stock Alert: ${lot.lot_number}`,
      message: `${lot.material_name} (${lot.lot_number}) dropped to ${updated.available_qty} ${lot.quantity_unit.replace('_', ' ')} (threshold ${updated.low_stock_threshold}).`,
      entityType: 'lot',
      entityId: lot.id,
    });
  }
}

export async function holdStock(
  d1: D1Database,
  user: AuthUser,
  input: z.infer<typeof stockHoldSchema>,
) {
  const qty = assertPositiveQty(input.quantity, 'Hold quantity');
  const lot = await getLotForMutation(d1, input.lotId);

  if (!gteQty(lot.available_qty, qty)) {
    throw new StockOperationError(
      409,
      `Cannot hold ${qty}. Only ${lot.available_qty} ${lot.quantity_unit.replace('_', ' ')} available in lot ${lot.lot_number}.`,
    );
  }

  const now = new Date().toISOString();
  const holdId = generateId('hld');
  const txId = generateId('tx');

  const insertHold = d1
    .prepare(
      `INSERT INTO lot_holds (
        id, lot_id, material_id, salesman_id, customer_name, customer_phone, project_ref,
        initial_held_qty, remaining_held_qty, converted_sold_qty, released_qty, quantity_unit,
        status, expires_at, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 'active', ?, ?, ?, ?)`,
    )
    .bind(
      holdId,
      lot.id,
      lot.material_id,
      user.id,
      input.customerName,
      input.customerPhone ?? '',
      input.projectRef ?? '',
      qty,
      qty,
      lot.quantity_unit,
      input.expiresAt ?? null,
      input.notes ?? '',
      now,
      now,
    );

  const insertTx = d1
    .prepare(
      `INSERT INTO stock_transactions (
        id, lot_id, material_id, warehouse_id, hold_id, user_id, action, quantity, quantity_unit,
        available_before, available_after, held_before, held_after, sold_before, sold_after,
        source_or_customer, reason, reference_no, remarks, created_at
      )
      SELECT
        ?, id, material_id, warehouse_id, ?, ?, 'HOLD', ?, quantity_unit,
        available_qty, ROUND(available_qty - ?, 4),
        held_qty, ROUND(held_qty + ?, 4),
        sold_qty, sold_qty,
        ?, 'Stock reserved for customer', ?, ?, ?
      FROM lots WHERE id = ?`,
    )
    .bind(
      txId,
      holdId,
      user.id,
      qty,
      qty,
      qty,
      input.customerName,
      input.projectRef ?? '',
      input.notes ?? '',
      now,
      lot.id,
    );

  const statusExpr = buildLotStatusSqlExpr(
    'ROUND(available_qty - ?, 4)',
    'ROUND(held_qty + ?, 4)',
  );
  const updateLot = d1
    .prepare(
      `UPDATE lots
       SET available_qty = ROUND(available_qty - ?, 4),
           held_qty = ROUND(held_qty + ?, 4),
           status = ${statusExpr},
           updated_at = ?
       WHERE id = ?`,
    )
    .bind(qty, qty, qty, qty, qty, qty, qty, now, lot.id);

  try {
    await d1.batch([insertHold, insertTx, updateLot, syncBumpStmt(d1, 'HOLD', now)]);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('CHECK constraint')) {
      throw new StockOperationError(409, 'Insufficient available stock for hold (concurrent update)');
    }
    throw err;
  }

  await createNotification(d1, {
    targetRole: 'admin',
    type: 'hold_created',
    title: `Stock Held: ${lot.lot_number}`,
    message: `${user.name} reserved ${qty} ${lot.quantity_unit.replace('_', ' ')} of ${lot.material_name} (${lot.lot_number}) for ${input.customerName}.`,
    entityType: 'lot',
    entityId: lot.id,
  });
  await maybeEmitLowStockAlert(d1, lot);

  const updatedLot = await d1.prepare(`SELECT * FROM lots WHERE id = ?`).bind(lot.id).first();
  const hold = await d1.prepare(`SELECT * FROM lot_holds WHERE id = ?`).bind(holdId).first();
  return { lot: updatedLot, hold, transactionId: txId };
}

export async function releaseHold(
  d1: D1Database,
  user: AuthUser,
  input: z.infer<typeof stockReleaseSchema>,
) {
  const qty = assertPositiveQty(input.quantity, 'Release quantity');
  const hold = await getHoldForMutation(d1, input.holdId);

  if (user.role === 'salesman' && hold.salesman_id !== user.id) {
    throw new StockOperationError(
      403,
      'Forbidden: salesmen can only release their own reservations',
    );
  }

  const lot = await getLotForMutation(d1, hold.lot_id);

  if (!gteQty(hold.remaining_held_qty, qty) || !gteQty(lot.held_qty, qty)) {
    throw new StockOperationError(
      409,
      `Cannot release ${qty}. Only ${hold.remaining_held_qty} ${lot.quantity_unit.replace('_', ' ')} remaining in this hold.`,
    );
  }

  const now = new Date().toISOString();
  const txId = generateId('tx');

  const insertTx = d1
    .prepare(
      `INSERT INTO stock_transactions (
        id, lot_id, material_id, warehouse_id, hold_id, user_id, action, quantity, quantity_unit,
        available_before, available_after, held_before, held_after, sold_before, sold_after,
        source_or_customer, reason, reference_no, remarks, created_at
      )
      SELECT
        ?, id, material_id, warehouse_id, ?, ?, 'RELEASE', ?, quantity_unit,
        available_qty, ROUND(available_qty + ?, 4),
        held_qty, ROUND(held_qty - ?, 4),
        sold_qty, sold_qty,
        ?, ?, '', ?, ?
      FROM lots WHERE id = ?`,
    )
    .bind(
      txId,
      hold.id,
      user.id,
      qty,
      qty,
      qty,
      hold.customer_name,
      input.reason ?? 'Reservation released',
      input.notes ?? '',
      now,
      lot.id,
    );

  const updateHold = d1
    .prepare(
      `UPDATE lot_holds
       SET remaining_held_qty = ROUND(remaining_held_qty - ?, 4),
           released_qty = ROUND(released_qty + ?, 4),
           status = CASE
             WHEN ROUND(remaining_held_qty - ?, 4) <= 0 AND converted_sold_qty > 0 THEN 'sold'
             WHEN ROUND(remaining_held_qty - ?, 4) <= 0 THEN 'released'
             ELSE 'partially_fulfilled'
           END,
           updated_at = ?
       WHERE id = ?`,
    )
    .bind(qty, qty, qty, qty, now, hold.id);

  const statusExpr = buildLotStatusSqlExpr(
    'ROUND(available_qty + ?, 4)',
    'ROUND(held_qty - ?, 4)',
  );
  const updateLot = d1
    .prepare(
      `UPDATE lots
       SET available_qty = ROUND(available_qty + ?, 4),
           held_qty = ROUND(held_qty - ?, 4),
           status = ${statusExpr},
           updated_at = ?
       WHERE id = ?`,
    )
    .bind(qty, qty, qty, qty, qty, qty, qty, now, lot.id);

  try {
    await d1.batch([insertTx, updateHold, updateLot, syncBumpStmt(d1, 'RELEASE', now)]);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('CHECK constraint')) {
      throw new StockOperationError(409, 'Release quantity exceeds remaining reserved quantity');
    }
    throw err;
  }

  const updatedLot = await d1.prepare(`SELECT * FROM lots WHERE id = ?`).bind(lot.id).first();
  const updatedHold = await d1.prepare(`SELECT * FROM lot_holds WHERE id = ?`).bind(hold.id).first();
  return { lot: updatedLot, hold: updatedHold, transactionId: txId };
}

export async function sellDirect(
  d1: D1Database,
  user: AuthUser,
  input: z.infer<typeof stockSoldSchema>,
) {
  const qty = assertPositiveQty(input.quantity, 'Sale quantity');
  const lot = await getLotForMutation(d1, input.lotId);

  if (!gteQty(lot.available_qty, qty)) {
    throw new StockOperationError(
      409,
      `Cannot sell ${qty}. Only ${lot.available_qty} ${lot.quantity_unit.replace('_', ' ')} available in lot ${lot.lot_number}.`,
    );
  }

  const now = new Date().toISOString();
  const txId = generateId('tx');

  const insertTx = d1
    .prepare(
      `INSERT INTO stock_transactions (
        id, lot_id, material_id, warehouse_id, hold_id, user_id, action, quantity, quantity_unit,
        available_before, available_after, held_before, held_after, sold_before, sold_after,
        source_or_customer, reason, reference_no, remarks, created_at
      )
      SELECT
        ?, id, material_id, warehouse_id, NULL, ?, 'SOLD', ?, quantity_unit,
        available_qty, ROUND(available_qty - ?, 4),
        held_qty, held_qty,
        sold_qty, ROUND(sold_qty + ?, 4),
        ?, ?, ?, ?, ?
      FROM lots WHERE id = ?`,
    )
    .bind(
      txId,
      user.id,
      qty,
      qty,
      qty,
      input.customerName,
      input.reason ?? 'Direct sale from available stock',
      input.referenceNo ?? '',
      input.notes ?? '',
      now,
      lot.id,
    );

  const statusExpr = buildLotStatusSqlExpr('ROUND(available_qty - ?, 4)', 'held_qty');
  const updateLot = d1
    .prepare(
      `UPDATE lots
       SET available_qty = ROUND(available_qty - ?, 4),
           sold_qty = ROUND(sold_qty + ?, 4),
           status = ${statusExpr},
           updated_at = ?
       WHERE id = ?`,
    )
    .bind(qty, qty, qty, qty, qty, now, lot.id);

  try {
    await d1.batch([insertTx, updateLot, syncBumpStmt(d1, 'SOLD', now)]);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('CHECK constraint')) {
      throw new StockOperationError(409, 'Insufficient available stock for sale');
    }
    throw err;
  }

  await maybeEmitLowStockAlert(d1, lot);

  const updatedLot = await d1.prepare(`SELECT * FROM lots WHERE id = ?`).bind(lot.id).first();
  return { lot: updatedLot, transactionId: txId };
}

export async function sellReservedHold(
  d1: D1Database,
  user: AuthUser,
  input: z.infer<typeof stockSellReservedSchema>,
) {
  const qty = assertPositiveQty(input.quantity, 'Sale quantity');
  const hold = await getHoldForMutation(d1, input.holdId);

  if (user.role === 'salesman' && hold.salesman_id !== user.id) {
    throw new StockOperationError(
      403,
      'Forbidden: salesmen can only convert their own reservations into sales',
    );
  }

  const lot = await getLotForMutation(d1, hold.lot_id);

  if (!gteQty(hold.remaining_held_qty, qty) || !gteQty(lot.held_qty, qty)) {
    throw new StockOperationError(
      409,
      `Cannot sell ${qty} from hold. Only ${hold.remaining_held_qty} ${lot.quantity_unit.replace('_', ' ')} remaining in reservation.`,
    );
  }

  const now = new Date().toISOString();
  const txId = generateId('tx');

  // IMPORTANT: SELL_RESERVED decreases held_qty and increases sold_qty. available_qty MUST NOT decrease again.
  const insertTx = d1
    .prepare(
      `INSERT INTO stock_transactions (
        id, lot_id, material_id, warehouse_id, hold_id, user_id, action, quantity, quantity_unit,
        available_before, available_after, held_before, held_after, sold_before, sold_after,
        source_or_customer, reason, reference_no, remarks, created_at
      )
      SELECT
        ?, id, material_id, warehouse_id, ?, ?, 'SELL_RESERVED', ?, quantity_unit,
        available_qty, available_qty,
        held_qty, ROUND(held_qty - ?, 4),
        sold_qty, ROUND(sold_qty + ?, 4),
        ?, ?, ?, ?, ?
      FROM lots WHERE id = ?`,
    )
    .bind(
      txId,
      hold.id,
      user.id,
      qty,
      qty,
      qty,
      hold.customer_name,
      input.reason ?? 'Converted reserved hold to sale',
      input.referenceNo ?? '',
      input.notes ?? '',
      now,
      lot.id,
    );

  const updateHold = d1
    .prepare(
      `UPDATE lot_holds
       SET remaining_held_qty = ROUND(remaining_held_qty - ?, 4),
           converted_sold_qty = ROUND(converted_sold_qty + ?, 4),
           status = CASE
             WHEN ROUND(remaining_held_qty - ?, 4) <= 0 THEN 'sold'
             ELSE 'partially_fulfilled'
           END,
           updated_at = ?
       WHERE id = ?`,
    )
    .bind(qty, qty, qty, now, hold.id);

  const statusExpr = buildLotStatusSqlExpr('available_qty', 'ROUND(held_qty - ?, 4)');
  const updateLot = d1
    .prepare(
      `UPDATE lots
       SET held_qty = ROUND(held_qty - ?, 4),
           sold_qty = ROUND(sold_qty + ?, 4),
           status = ${statusExpr},
           updated_at = ?
       WHERE id = ?`,
    )
    .bind(qty, qty, qty, qty, now, lot.id);

  try {
    await d1.batch([insertTx, updateHold, updateLot, syncBumpStmt(d1, 'SELL_RESERVED', now)]);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('CHECK constraint')) {
      throw new StockOperationError(409, 'Sale quantity exceeds reserved hold quantity');
    }
    throw err;
  }

  await createNotification(d1, {
    targetRole: 'admin',
    type: 'hold_sold',
    title: `Reservation Sold: ${lot.lot_number}`,
    message: `${user.name} converted ${qty} ${lot.quantity_unit.replace('_', ' ')} from hold for ${hold.customer_name} into a final sale.`,
    entityType: 'lot',
    entityId: lot.id,
  });

  const updatedLot = await d1.prepare(`SELECT * FROM lots WHERE id = ?`).bind(lot.id).first();
  const updatedHold = await d1.prepare(`SELECT * FROM lot_holds WHERE id = ?`).bind(hold.id).first();
  return { lot: updatedLot, hold: updatedHold, transactionId: txId };
}

export async function stockInExisting(
  d1: D1Database,
  user: AuthUser,
  input: z.infer<typeof stockInExistingSchema>,
) {
  const qty = assertPositiveQty(input.quantity, 'Stock In quantity');
  const lot = await getLotForMutation(d1, input.lotId);
  const now = new Date().toISOString();
  const txId = generateId('tx');
  const slabDelta = input.slabCountDelta ?? 0;

  const insertTx = d1
    .prepare(
      `INSERT INTO stock_transactions (
        id, lot_id, material_id, warehouse_id, hold_id, user_id, action, quantity, quantity_unit,
        available_before, available_after, held_before, held_after, sold_before, sold_after,
        source_or_customer, reason, reference_no, remarks, created_at
      )
      SELECT
        ?, id, material_id, warehouse_id, NULL, ?, 'STOCK_IN', ?, quantity_unit,
        available_qty, ROUND(available_qty + ?, 4),
        held_qty, held_qty,
        sold_qty, sold_qty,
        ?, ?, ?, ?, ?
      FROM lots WHERE id = ?`,
    )
    .bind(
      txId,
      user.id,
      qty,
      qty,
      input.source,
      input.reason,
      input.referenceNo ?? '',
      input.notes ?? '',
      now,
      lot.id,
    );

  const statusExpr = buildLotStatusSqlExpr('ROUND(available_qty + ?, 4)', 'held_qty');
  const updateLot = d1
    .prepare(
      `UPDATE lots
       SET initial_qty = ROUND(initial_qty + ?, 4),
           available_qty = ROUND(available_qty + ?, 4),
           slab_count = slab_count + ?,
           status = ${statusExpr},
           updated_at = ?
       WHERE id = ?`,
    )
    .bind(qty, qty, slabDelta, qty, qty, qty, now, lot.id);

  await d1.batch([insertTx, updateLot, syncBumpStmt(d1, 'STOCK_IN', now)]);

  await createNotification(d1, {
    targetRole: 'all',
    type: 'stock_in',
    title: `Stock Added: ${lot.lot_number}`,
    message: `Added ${qty} ${lot.quantity_unit.replace('_', ' ')} to ${lot.material_name} (${lot.lot_number}) from ${input.source}.`,
    entityType: 'lot',
    entityId: lot.id,
  });

  const updatedLot = await d1.prepare(`SELECT * FROM lots WHERE id = ?`).bind(lot.id).first();
  return { lot: updatedLot, transactionId: txId };
}

export async function stockInNewLot(
  d1: D1Database,
  user: AuthUser,
  input: z.infer<typeof stockInNewLotSchema>,
) {
  const l = input.lot;
  const qty = assertPositiveQty(l.initialQty, 'Initial quantity');

  const mat = await d1
    .prepare(`SELECT id, name, status FROM materials WHERE id = ? LIMIT 1`)
    .bind(l.materialId)
    .first<{ id: string; name: string; status: string }>();
  if (!mat) {
    throw new StockOperationError(404, 'Material not found');
  }
  if (mat.status === 'archived') {
    throw new StockOperationError(400, 'Cannot add a lot to an archived material');
  }

  const wh = await d1
    .prepare(`SELECT id, status FROM warehouses WHERE id = ? LIMIT 1`)
    .bind(l.warehouseId)
    .first<{ id: string; status: string }>();
  if (!wh) {
    throw new StockOperationError(404, 'Warehouse not found');
  }

  const existingLot = await d1
    .prepare(`SELECT id FROM lots WHERE UPPER(lot_number) = UPPER(?) LIMIT 1`)
    .bind(l.lotNumber)
    .first<{ id: string }>();
  if (existingLot) {
    throw new StockOperationError(409, `Lot number "${l.lotNumber}" already exists`);
  }

  const now = new Date().toISOString();
  const lotId = generateId('lot');
  const txId = generateId('tx');
  const lowThreshold = roundQty(l.lowStockThreshold ?? 200);
  const status = computeLotStatus({
    availableQty: qty,
    heldQty: 0,
    lowStockThreshold: lowThreshold,
  });

  const insertLot = d1
    .prepare(
      `INSERT INTO lots (
        id, lot_number, material_id, thickness_mm, process, length_inches, width_inches,
        slab_count, quantity_unit, initial_qty, available_qty, held_qty, sold_qty,
        low_stock_threshold, warehouse_id, rack_location, aisle, bay,
        photographs, videos, arrival_date, supplier_name, notes, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      lotId,
      l.lotNumber.toUpperCase(),
      l.materialId,
      roundQty(l.thicknessMm),
      l.process,
      l.lengthInches ?? null,
      l.widthInches ?? null,
      l.slabCount ?? 0,
      l.quantityUnit,
      qty,
      qty,
      lowThreshold,
      l.warehouseId,
      l.rackLocation,
      l.aisle ?? 1,
      (l.bay ?? 'A').toUpperCase(),
      JSON.stringify(l.photographs ?? []),
      JSON.stringify(l.videos ?? []),
      l.arrivalDate ?? now.slice(0, 10),
      l.supplierName || input.source,
      l.notes ?? '',
      status,
      now,
      now,
    );

  const insertTx = d1
    .prepare(
      `INSERT INTO stock_transactions (
        id, lot_id, material_id, warehouse_id, hold_id, user_id, action, quantity, quantity_unit,
        available_before, available_after, held_before, held_after, sold_before, sold_after,
        source_or_customer, reason, reference_no, remarks, created_at
      ) VALUES (?, ?, ?, ?, NULL, ?, 'STOCK_IN', ?, ?, 0, ?, 0, 0, 0, 0, ?, ?, ?, ?, ?)`,
    )
    .bind(
      txId,
      lotId,
      l.materialId,
      l.warehouseId,
      user.id,
      qty,
      l.quantityUnit,
      qty,
      input.source,
      input.reason,
      input.referenceNo ?? '',
      l.notes ?? '',
      now,
    );

  await d1.batch([insertLot, insertTx, syncBumpStmt(d1, 'STOCK_IN_NEW_LOT', now)]);

  await createNotification(d1, {
    targetRole: 'all',
    type: 'stock_in',
    title: `New Lot Added: ${l.lotNumber.toUpperCase()}`,
    message: `Created lot ${l.lotNumber.toUpperCase()} (${l.thicknessMm}mm ${l.process}) for ${mat.name} with ${qty} ${l.quantityUnit.replace('_', ' ')}.`,
    entityType: 'lot',
    entityId: lotId,
  });

  const createdLot = await d1.prepare(`SELECT * FROM lots WHERE id = ?`).bind(lotId).first();
  return { lot: createdLot, transactionId: txId };
}

export function previewNewStatus(availableQty: number, heldQty: number, threshold: number) {
  return computeLotStatus({
    availableQty: roundQty(availableQty),
    heldQty: roundQty(heldQty),
    lowStockThreshold: roundQty(threshold),
  });
}

export { addQty, subQty };
