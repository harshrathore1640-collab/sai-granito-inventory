import { describe, expect, it } from 'vitest';
import {
  addQty,
  aggregateByUnit,
  assertPositiveQty,
  computeLotStatus,
  formatUnitTotals,
  subQty,
} from '../../src/shared/quantity';
import {
  stockHoldSchema,
  stockSoldSchema,
} from '../../src/shared/schemas';

describe('quantity precision and unit isolation', () => {
  it('avoids floating-point drift on fractional stone quantities', () => {
    expect(subQty(1000.1, 0.1)).toBe(1000);
    expect(addQty(0.1, 0.2)).toBe(0.3);
    expect(subQty(1200, 25.375)).toBe(1174.625);
  });

  it('rejects zero, negative, non-finite, and >4 decimal quantities', () => {
    expect(() => assertPositiveQty(0)).toThrow();
    expect(() => assertPositiveQty(-10)).toThrow();
    expect(() => assertPositiveQty(Number.NaN)).toThrow();
    expect(() => assertPositiveQty(Number.POSITIVE_INFINITY)).toThrow();
    expect(() => assertPositiveQty(1.12345)).toThrow();
    expect(assertPositiveQty(12.25)).toBe(12.25);
  });

  it('never combines incompatible units when aggregating totals', () => {
    const totals = aggregateByUnit(
      [
        { qty: 1200, unit: 'sq_ft' as const },
        { qty: 850.5, unit: 'sq_ft' as const },
        { qty: 40, unit: 'sq_m' as const },
        { qty: 12, unit: 'slabs' as const },
      ],
      (r) => r.unit,
      (r) => r.qty,
    );

    expect(totals.sq_ft).toBe(2050.5);
    expect(totals.sq_m).toBe(40);
    expect(totals.slabs).toBe(12);
    expect(formatUnitTotals(totals)).toBe('2,050.5 sq. ft. · 40 sq. m. · 12 slabs');
  });

  it('computes accurate lot statuses across balances', () => {
    expect(
      computeLotStatus({ availableQty: 500, heldQty: 0, lowStockThreshold: 200 }),
    ).toBe('available');
    expect(
      computeLotStatus({ availableQty: 150, heldQty: 0, lowStockThreshold: 200 }),
    ).toBe('low_stock');
    expect(
      computeLotStatus({ availableQty: 0, heldQty: 100, lowStockThreshold: 200 }),
    ).toBe('held');
    expect(
      computeLotStatus({ availableQty: 0, heldQty: 0, lowStockThreshold: 200 }),
    ).toBe('out_of_stock');
    expect(
      computeLotStatus({
        availableQty: 500,
        heldQty: 0,
        lowStockThreshold: 200,
        archived: true,
      }),
    ).toBe('archived');
  });

  it('validates Zod stock schemas cleanly', () => {
    expect(
      stockHoldSchema.safeParse({
        lotId: 'lot_ott_001',
        quantity: 200.5,
        customerName: 'Oberoi Interiors',
      }).success,
    ).toBe(true);

    expect(
      stockHoldSchema.safeParse({
        lotId: 'lot_ott_001',
        quantity: 0,
        customerName: 'Oberoi Interiors',
      }).success,
    ).toBe(false);

    expect(
      stockSoldSchema.safeParse({
        lotId: 'lot_ott_001',
        quantity: -5,
        customerName: 'Buyer',
      }).success,
    ).toBe(false);
  });
});
