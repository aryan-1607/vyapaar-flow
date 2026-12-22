import { describe, it, expect } from 'vitest';
import { calculateOrderTotals } from './orderTotals';

describe('calculateOrderTotals', () => {
  it('matches backend Day 2 example (4 x 100 @ 18% + 2 x 49.50 @ 0%, discount 10 -> 561)', () => {
    const res = calculateOrderTotals(
      [
        { unitPrice: 100, taxPct: 18, qty: 4 },
        { unitPrice: 49.5, taxPct: 0, qty: 2 },
      ],
      10
    );
    expect(res.subtotal).toBe(499);
    expect(res.tax).toBe(72);
    expect(res.discount).toBe(10);
    expect(res.total).toBe(561);
    expect(res.discountTooHigh).toBe(false);
  });

  it('sets discountTooHigh when discount exceeds subtotal', () => {
    const res = calculateOrderTotals([{ unitPrice: 100, taxPct: 18, qty: 1 }], 150);
    expect(res.discountTooHigh).toBe(true);
  });

  it('avoids floating point error for 3 x 0.10', () => {
    const res = calculateOrderTotals([{ unitPrice: 0.1, taxPct: 0, qty: 3 }], 0);
    expect(res.subtotal).toBe(0.3);
    expect(res.total).toBe(0.3);
  });

  it('handles zero items, zero price, zero qty, and discount on zero subtotal', () => {
    expect(calculateOrderTotals([], 0)).toEqual({
      subtotal: 0,
      tax: 0,
      discount: 0,
      total: 0,
      discountTooHigh: false,
    });
    expect(calculateOrderTotals([], 10).discountTooHigh).toBe(true);
    expect(calculateOrderTotals([{ unitPrice: 0, taxPct: 18, qty: 5 }], 0)).toEqual({
      subtotal: 0,
      tax: 0,
      discount: 0,
      total: 0,
      discountTooHigh: false,
    });
    expect(calculateOrderTotals([{ unitPrice: 100, taxPct: 18, qty: 0 }], 0).total).toBe(0);
    expect(calculateOrderTotals([{ unitPrice: 100, taxPct: 0, qty: 1 }], -5).discount).toBe(0);
  });
});
