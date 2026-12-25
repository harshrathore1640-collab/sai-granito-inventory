import { Hono } from 'hono';
import { z } from 'zod';
import { bulkImportRowSchema } from '@shared/schemas';
import { computeLotStatus, roundQty } from '@shared/quantity';
import type { AppEnv } from '../types';
import { requireRole } from '../lib/auth';
import { generateId } from '../lib/crypto';
import { bumpSyncState } from '../lib/sync';

export const importExportRoutes = new Hono<AppEnv>();

importExportRoutes.use('*', requireRole('admin'));

const bulkImportRequestSchema = z.object({
  rows: z.array(z.unknown()).min(1).max(500),
});

importExportRoutes.post('/materials-lots', async (c) => {
  const user = c.get('user')!;
  const body = await c.req.json().catch(() => null);
  const parsed = bulkImportRequestSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Provide between 1 and 500 import rows.' }, 400);
  }

  const d1 = c.env.DB;
  const warehousesRes = await d1.prepare(`SELECT id, code FROM warehouses`).all<{ id: string; code: string }>();
  const whByCode = new Map<string, string>();
  for (const w of warehousesRes.results ?? []) {
    whByCode.set(w.code.toUpperCase(), w.id);
  }

  let createdMaterials = 0;
  let updatedMaterials = 0;
  let createdLots = 0;
  let stockedInLots = 0;
  const errors: Array<{ row: number; message: string }> = [];

  const now = new Date().toISOString();

  for (let i = 0; i < parsed.data.rows.length; i++) {
    const rowResult = bulkImportRowSchema.safeParse(parsed.data.rows[i]);
    if (!rowResult.success) {
      errors.push({
        row: i + 1,
        message: rowResult.error.issues.map((iss) => `${iss.path.join('.')}: ${iss.message}`).join('; '),
      });
      continue;
    }

    const r = rowResult.data;
    const warehouseId = whByCode.get(r.warehouseCode.toUpperCase());
    if (!warehouseId) {
      errors.push({
        row: i + 1,
        message: `Unknown warehouse code "${r.warehouseCode}"`,
      });
      continue;
    }

    // Find or create material by SKU
    let material = await d1
      .prepare(`SELECT id FROM materials WHERE UPPER(sku) = UPPER(?) LIMIT 1`)
      .bind(r.sku)
      .first<{ id: string }>();

    if (!material) {
      const matId = generateId('mat');
      await d1
        .prepare(
          `INSERT INTO materials (
            id, sku, name, category, color, origin, description,
            additional_images, videos, reorder_level, default_unit,
            status, created_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, '', '[]', '[]', 250, ?, 'active', ?, ?, ?)`,
        )
        .bind(
          matId,
          r.sku.toUpperCase(),
          r.materialName,
          r.category,
          r.color,
          r.origin,
          r.quantityUnit,
          user.id,
          now,
          now,
        )
        .run();
      material = { id: matId };
      createdMaterials++;
    } else {
      updatedMaterials++;
    }

    // Check existing lot by lot_number
    const existingLot = await d1
      .prepare(`SELECT id, material_id, quantity_unit, available_qty, held_qty, low_stock_threshold FROM lots WHERE UPPER(lot_number) = UPPER(?) LIMIT 1`)
      .bind(r.lotNumber)
      .first<{
        id: string;
        material_id: string;
        quantity_unit: string;
        available_qty: number;
        held_qty: number;
        low_stock_threshold: number;
      }>();

    if (!existingLot) {
      const lotId = generateId('lot');
      const txId = generateId('tx');
      const qty = roundQty(r.quantity);
      const status = computeLotStatus({
        availableQty: qty,
        heldQty: 0,
        lowStockThreshold: 200,
      });

      await d1.batch([
        d1
          .prepare(
            `INSERT INTO lots (
              id, lot_number, material_id, thickness_mm, process, length_inches, width_inches,
              slab_count, quantity_unit, initial_qty, available_qty, held_qty, sold_qty,
              low_stock_threshold, warehouse_id, rack_location, aisle, bay,
              photographs, videos, arrival_date, supplier_name, notes, status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 200, ?, ?, 1, 'A', '[]', '[]', ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            lotId,
            r.lotNumber.toUpperCase(),
            material.id,
            r.thicknessMm,
            r.process,
            r.lengthInches ?? null,
            r.widthInches ?? null,
            r.slabCount ?? 0,
            r.quantityUnit,
            qty,
            qty,
            warehouseId,
            r.rackLocation,
            now.slice(0, 10),
            r.supplierName ?? 'Bulk Excel Import',
            r.notes ?? '',
            status,
            now,
            now,
          ),
        d1
          .prepare(
            `INSERT INTO stock_transactions (
              id, lot_id, material_id, warehouse_id, hold_id, user_id, action, quantity, quantity_unit,
              available_before, available_after, held_before, held_after, sold_before, sold_after,
              source_or_customer, reason, reference_no, remarks, created_at
            ) VALUES (?, ?, ?, ?, NULL, ?, 'STOCK_IN', ?, ?, 0, ?, 0, 0, 0, 0, ?, 'Bulk Excel/CSV Import', 'BULK-IMPORT', ?, ?)`,
          )
          .bind(
            txId,
            lotId,
            material.id,
            warehouseId,
            user.id,
            qty,
            r.quantityUnit,
            qty,
            r.supplierName ?? 'Bulk Excel Import',
            r.notes ?? '',
            now,
          ),
      ]);
      createdLots++;
    } else if (existingLot.quantity_unit !== r.quantityUnit) {
      errors.push({
        row: i + 1,
        message: `Lot "${r.lotNumber}" uses unit "${existingLot.quantity_unit}", cannot import incompatible unit "${r.quantityUnit}"`,
      });
    } else {
      const qty = roundQty(r.quantity);
      const txId = generateId('tx');
      await d1.batch([
        d1
          .prepare(
            `INSERT INTO stock_transactions (
              id, lot_id, material_id, warehouse_id, hold_id, user_id, action, quantity, quantity_unit,
              available_before, available_after, held_before, held_after, sold_before, sold_after,
              source_or_customer, reason, reference_no, remarks, created_at
            )
            SELECT
              ?, id, material_id, warehouse_id, NULL, ?, 'STOCK_IN', ?, quantity_unit,
              available_qty, ROUND(available_qty + ?, 4), held_qty, held_qty, sold_qty, sold_qty,
              ?, 'Bulk Excel/CSV Import', 'BULK-IMPORT', ?, ?
            FROM lots WHERE id = ?`,
          )
          .bind(
            txId,
            user.id,
            qty,
            qty,
            r.supplierName ?? 'Bulk Excel Import',
            r.notes ?? '',
            now,
            existingLot.id,
          ),
        d1
          .prepare(
            `UPDATE lots
             SET initial_qty = ROUND(initial_qty + ?, 4),
                 available_qty = ROUND(available_qty + ?, 4),
                 slab_count = slab_count + ?,
                 status = CASE
                   WHEN ROUND(available_qty + ?, 4) <= low_stock_threshold THEN 'low_stock'
                   ELSE 'available'
                 END,
                 updated_at = ?
             WHERE id = ?`,
          )
          .bind(qty, qty, r.slabCount ?? 0, qty, now, existingLot.id),
      ]);
      stockedInLots++;
    }
  }

  await bumpSyncState(d1, 'BULK_IMPORT', c.env, {
    actorName: user.name,
    summary: `Bulk imported ${createdLots} new lots and stocked ${stockedInLots} existing lots`,
  });

  return c.json({
    createdMaterials,
    updatedMaterials,
    createdLots,
    stockedInLots,
    errorCount: errors.length,
    errors,
  });
});
