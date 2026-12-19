const toPaise = (n) => Math.round(Number(n || 0) * 100);

/**
 * Calculates order totals in integer paise matching the backend formula:
 * - lineTotal = unitPrice (paise) * qty
 * - lineTax = round(lineTotal * taxPct / 100) per line
 * - discount is a flat amount before tax (does not reduce tax)
 * - total = subtotal - discount + tax
 */
export function calculateOrderTotals(lines = [], discount = 0) {
  let subtotalPaise = 0;
  let taxPaise = 0;

  for (const line of lines) {
    const qty = Math.max(0, Math.floor(Number(line.qty) || 0));
    const unitPaise = toPaise(line.unitPrice ?? line.sell_price ?? 0);
    const taxPct = Number(line.taxPct ?? line.tax_pct ?? 0);
    const lineTotal = unitPaise * qty;
    const lineTax = Math.round((lineTotal * taxPct) / 100);
    subtotalPaise += lineTotal;
    taxPaise += lineTax;
  }

  const discountPaise = Math.max(0, toPaise(discount));
  const discountTooHigh = discountPaise > subtotalPaise;
  const totalPaise = subtotalPaise - discountPaise + taxPaise;

  return {
    subtotal: subtotalPaise / 100,
    tax: taxPaise / 100,
    discount: discountPaise / 100,
    total: totalPaise / 100,
    discountTooHigh,
  };
}
