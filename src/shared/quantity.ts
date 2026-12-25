import { QUANTITY_UNITS, QUANTITY_UNIT_META, type LotStatus, type QuantityUnit } from './constants';

const SCALE = 10_000;

export function toScaledQty(value: number): number {
  return Math.round(value * SCALE);
}

export function fromScaledQty(scaled: number): number {
  return scaled / SCALE;
}

export function roundQty(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * SCALE) / SCALE;
}

export function addQty(a: number, b: number): number {
  return fromScaledQty(toScaledQty(a) + toScaledQty(b));
}

export function subQty(a: number, b: number): number {
  return fromScaledQty(toScaledQty(a) - toScaledQty(b));
}

export function gteQty(a: number, b: number): boolean {
  return toScaledQty(a) >= toScaledQty(b);
}

export function gtQty(a: number, b: number): boolean {
  return toScaledQty(a) > toScaledQty(b);
}

export function hasMaxFourDecimals(value: number): boolean {
  if (!Number.isFinite(value)) return false;
  return Math.abs(value * SCALE - Math.round(value * SCALE)) < 1e-6;
}

export function assertPositiveQty(value: unknown, fieldName = 'quantity'): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${fieldName} must be a valid finite number.`);
  }
  if (value <= 0) {
    throw new Error(`${fieldName} must be greater than zero.`);
  }
  if (!hasMaxFourDecimals(value)) {
    throw new Error(`${fieldName} supports up to 4 decimal places.`);
  }
  return roundQty(value);
}

export function formatQty(value: number, maxDecimals = 2): string {
  const rounded = roundQty(value);
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  }).format(rounded);
}

export function formatQtyWithUnit(value: number, unit: QuantityUnit, maxDecimals = 2): string {
  const meta = QUANTITY_UNIT_META[unit] ?? QUANTITY_UNIT_META.sq_ft;
  return `${formatQty(value, maxDecimals)} ${meta.shortLabel}`;
}

export type UnitTotals = Partial<Record<QuantityUnit, number>>;

/**
 * Aggregates quantities strictly by unit so incompatible units (e.g. sq_ft vs slabs)
 * are never summed into a single misleading figure.
 */
export function aggregateByUnit<T>(
  rows: readonly T[],
  getUnit: (row: T) => QuantityUnit,
  getQty: (row: T) => number,
): UnitTotals {
  const scaledTotals: Partial<Record<QuantityUnit, number>> = {};

  for (const row of rows) {
    const unit = getUnit(row);
    const qty = getQty(row);
    if (!Number.isFinite(qty) || qty === 0) continue;
    scaledTotals[unit] = (scaledTotals[unit] ?? 0) + toScaledQty(qty);
  }

  const result: UnitTotals = {};
  for (const unit of QUANTITY_UNITS) {
    const scaled = scaledTotals[unit];
    if (scaled !== undefined && scaled !== 0) {
      result[unit] = fromScaledQty(scaled);
    }
  }
  return result;
}

export function formatUnitTotals(totals: UnitTotals, emptyLabel = '0 sq. ft.'): string {
  const parts: string[] = [];
  for (const unit of QUANTITY_UNITS) {
    const val = totals[unit];
    if (val !== undefined && val > 0) {
      parts.push(formatQtyWithUnit(val, unit));
    }
  }
  return parts.length > 0 ? parts.join(' · ') : emptyLabel;
}

export function computeLotStatus(params: {
  availableQty: number;
  heldQty: number;
  lowStockThreshold: number;
  archived?: boolean;
}): LotStatus {
  if (params.archived) return 'archived';
  const available = toScaledQty(params.availableQty);
  const held = toScaledQty(params.heldQty);
  const threshold = toScaledQty(params.lowStockThreshold);

  if (available <= 0 && held <= 0) return 'out_of_stock';
  if (available <= 0 && held > 0) return 'held';
  if (available <= threshold) return 'low_stock';
  return 'available';
}
