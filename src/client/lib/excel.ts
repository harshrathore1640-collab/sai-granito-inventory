import * as XLSX from 'xlsx';
import type { BulkImportRow } from '@shared/schemas';

export function exportMaterialsWorkbook(
  materials: Array<Record<string, unknown>>,
  filename = `sai-granito-materials-${new Date().toISOString().slice(0, 10)}.xlsx`,
) {
  const materialRows = materials.map((m) => ({
    SKU: m.sku,
    'Material Name': m.name,
    Category: m.category,
    Color: m.color,
    Origin: m.origin,
    Status: m.status,
    'Lot Count': m.lot_count ?? (Array.isArray(m.lots) ? m.lots.length : 0),
    'Available (sq. ft.)': m.available_sq_ft ?? 0,
    'Held (sq. ft.)': m.held_sq_ft ?? 0,
    'Sold (sq. ft.)': m.sold_sq_ft ?? 0,
    'Reorder Level': m.reorder_level ?? 250,
    'Created Date': String(m.created_at ?? '').slice(0, 10),
  }));

  const lotRows: Array<Record<string, unknown>> = [];
  for (const m of materials) {
    const lots = Array.isArray(m.lots) ? (m.lots as Array<Record<string, unknown>>) : [];
    for (const l of lots) {
      lotRows.push({
        SKU: m.sku,
        'Material Name': m.name,
        'Lot Number': l.lot_number,
        'Thickness (mm)': l.thickness_mm,
        'Process / Finish': l.process,
        'Length (in)': l.length_inches ?? '',
        'Width (in)': l.width_inches ?? '',
        Slabs: l.slab_count ?? 0,
        Unit: l.quantity_unit,
        'Available Qty': l.available_qty,
        'Held Qty': l.held_qty,
        'Sold Qty': l.sold_qty,
        Warehouse: l.warehouse_name ?? l.warehouse_code ?? '',
        'Rack Location': l.rack_location,
        Status: l.status,
      });
    }
  }

  const wb = XLSX.utils.book_new();
  const wsMat = XLSX.utils.json_to_sheet(materialRows);
  XLSX.utils.book_append_sheet(wb, wsMat, 'Materials');
  if (lotRows.length > 0) {
    const wsLots = XLSX.utils.json_to_sheet(lotRows);
    XLSX.utils.book_append_sheet(wb, wsLots, 'Lots & Slabs');
  }
  XLSX.writeFile(wb, filename);
}

export function exportLotsWorkbook(
  lots: Array<Record<string, unknown>>,
  filename = `sai-granito-lots-${new Date().toISOString().slice(0, 10)}.xlsx`,
) {
  const rows = lots.map((l) => ({
    'Lot Number': l.lot_number,
    SKU: l.material_sku ?? '',
    'Material Name': l.material_name ?? '',
    Category: l.material_category ?? '',
    'Thickness (mm)': l.thickness_mm,
    Finish: l.process,
    'Length (in)': l.length_inches ?? '',
    'Width (in)': l.width_inches ?? '',
    Slabs: l.slab_count ?? 0,
    Unit: l.quantity_unit,
    'Initial Qty': l.initial_qty,
    'Available Qty': l.available_qty,
    'Held Qty': l.held_qty,
    'Sold Qty': l.sold_qty,
    Warehouse: l.warehouse_name ?? '',
    'Rack Location': l.rack_location,
    Status: l.status,
    'Arrival Date': l.arrival_date ?? '',
  }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Lots & Slabs');
  XLSX.writeFile(wb, filename);
}

export function exportTransactionsWorkbook(
  transactions: Array<Record<string, unknown>>,
  filename = `sai-granito-transactions-${new Date().toISOString().slice(0, 10)}.xlsx`,
) {
  const rows = transactions.map((t) => ({
    Timestamp: t.created_at,
    Action: t.action,
    'Lot Number': t.lot_number ?? '',
    Material: t.material_name ?? '',
    SKU: t.material_sku ?? '',
    Quantity: t.quantity,
    Unit: t.quantity_unit,
    'Available Before': t.available_before,
    'Available After': t.available_after,
    'Held Before': t.held_before,
    'Held After': t.held_after,
    'Sold Before': t.sold_before,
    'Sold After': t.sold_after,
    'Customer / Source': t.source_or_customer,
    'Performed By': t.user_name ?? '',
    Reference: t.reference_no ?? '',
    Reason: t.reason ?? '',
  }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Stock Transactions');
  XLSX.writeFile(wb, filename);
}

export function downloadBulkImportTemplate() {
  const sampleRows = [
    {
      sku: 'SG-MAR-001',
      materialName: 'Ottoman Marble',
      category: 'Marble',
      color: 'Beige / Cream',
      origin: 'Turkey',
      lotNumber: 'OTT-004',
      thicknessMm: 18,
      process: 'Polished',
      lengthInches: 118,
      widthInches: 72,
      slabCount: 28,
      quantityUnit: 'sq_ft',
      quantity: 1050.5,
      warehouseCode: 'WH-KISHANGARH',
      rackLocation: 'Aisle 1 - Rack D',
      supplierName: 'Anatolia Quarry Exports',
      notes: 'Container #AN-402',
    },
    {
      sku: 'SG-GRN-999',
      materialName: 'Cosmic Black Reserve',
      category: 'Granite',
      color: 'Black',
      origin: 'Brazil',
      lotNumber: 'COS-001',
      thicknessMm: 20,
      process: 'Leather',
      lengthInches: 122,
      widthInches: 74,
      slabCount: 22,
      quantityUnit: 'sq_ft',
      quantity: 820,
      warehouseCode: 'WH-JAIPUR',
      rackLocation: 'Aisle 2 - Rack B',
      supplierName: 'Vitoria Granite Brazil',
      notes: 'Resin-finished bundle',
    },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sampleRows), 'Import Template');
  XLSX.writeFile(wb, 'sai-granito-import-template.xlsx');
}

export async function parseImportFile(file: File): Promise<Array<Partial<BulkImportRow>>> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) return [];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[firstSheet], {
    defval: '',
  });

  return rawRows.map((raw) => {
    const get = (...keys: string[]) => {
      for (const k of keys) {
        if (raw[k] !== undefined && raw[k] !== '') return raw[k];
      }
      return undefined;
    };

    const rawUnit = String(get('quantityUnit', 'Unit', 'unit') ?? 'sq_ft').trim().toLowerCase();
    const unit =
      rawUnit === 'sq. m.' || rawUnit === 'sq_m' || rawUnit === 'sqm'
        ? 'sq_m'
        : rawUnit === 'slabs'
          ? 'slabs'
          : rawUnit === 'blocks'
            ? 'blocks'
            : 'sq_ft';

    return {
      sku: String(get('sku', 'SKU') ?? '').trim(),
      materialName: String(get('materialName', 'Material Name', 'Material', 'name') ?? '').trim(),
      category: String(get('category', 'Category') ?? 'Marble').trim() as BulkImportRow['category'],
      color: String(get('color', 'Color') ?? 'Beige / Cream').trim(),
      origin: String(get('origin', 'Origin') ?? 'India').trim(),
      lotNumber: String(get('lotNumber', 'Lot Number', 'lot_number', 'Lot No') ?? '').trim(),
      thicknessMm: Number(get('thicknessMm', 'Thickness (mm)', 'Thickness', 'thickness_mm') ?? 18),
      process: String(get('process', 'Process', 'Finish', 'Process / Finish') ?? 'Polished').trim(),
      lengthInches: get('lengthInches', 'Length (in)') ? Number(get('lengthInches', 'Length (in)')) : undefined,
      widthInches: get('widthInches', 'Width (in)') ? Number(get('widthInches', 'Width (in)')) : undefined,
      slabCount: Number(get('slabCount', 'Slabs', 'slab_count') ?? 0) || 0,
      quantityUnit: unit,
      quantity: Number(get('quantity', 'Quantity', 'Qty', 'Available Qty') ?? 0),
      warehouseCode: String(get('warehouseCode', 'Warehouse Code', 'Warehouse', 'warehouse_code') ?? 'WH-KISHANGARH').trim(),
      rackLocation: String(get('rackLocation', 'Rack Location', 'rack_location') ?? 'Aisle 1 - Rack A').trim(),
      supplierName: String(get('supplierName', 'Supplier', 'Source') ?? 'Bulk Excel Import').trim(),
      notes: String(get('notes', 'Notes') ?? '').trim(),
    };
  });
}
