// N2: Seed 6 months of realistic demo orders for an existing tenant so AI Forecast & Chat have data.
// Usage: node scripts/seedDemo.js owner@example.com
const { pool, withTransaction } = require('../src/config/db');

const DEMO_PRODUCTS = [
  { sku: 'DEMO-PEN-01', name: 'Gel Pen Black (Pack of 10)', unit: 'box', costPrice: 60, sellPrice: 120, taxPct: 12, reorderLevel: 25, initialStock: 400 },
  { sku: 'DEMO-NB-A4', name: 'A4 Spiral Notebook 200pg', unit: 'pcs', costPrice: 45, sellPrice: 95, taxPct: 12, reorderLevel: 40, initialStock: 350 },
  { sku: 'DEMO-PAPER-500', name: 'A4 Copier Paper 500 Sheets', unit: 'box', costPrice: 180, sellPrice: 265, taxPct: 18, reorderLevel: 15, initialStock: 180 },
  { sku: 'DEMO-MKR-SET', name: 'Whiteboard Marker Set (4pc)', unit: 'box', costPrice: 55, sellPrice: 110, taxPct: 18, reorderLevel: 20, initialStock: 90 },
  { sku: 'DEMO-CALC-12', name: 'Desktop Calculator 12-Digit', unit: 'pcs', costPrice: 210, sellPrice: 399, taxPct: 18, reorderLevel: 10, initialStock: 18 },
];

const DEMO_CUSTOMERS = [
  { name: 'Sharma Enterprises', email: 'sharma@demo.local', phone: '+91 98100 11111', billingAddress: '14 Connaught Place, New Delhi' },
  { name: 'Patel Stationery Mart', email: 'patel@demo.local', phone: '+91 98200 22222', billingAddress: '42 CG Road, Ahmedabad' },
  { name: 'Metro Office Supplies', email: 'metro@demo.local', phone: '+91 98300 33333', billingAddress: '88 MG Road, Bengaluru' },
];

(async () => {
  const targetEmail = (process.argv[2] || '').trim().toLowerCase();
  if (!targetEmail) {
    console.error('Usage: node scripts/seedDemo.js <existing-user-email>');
    process.exit(1);
  }

  const userRes = await pool.query('SELECT id, tenant_id FROM users WHERE lower(email) = $1', [targetEmail]);
  if (!userRes.rows[0]) {
    console.error(`User not found: ${targetEmail}`);
    process.exit(1);
  }
  const { id: userId, tenant_id: tenantId } = userRes.rows[0];

  await withTransaction(async (client) => {
    const productIds = [];
    for (const p of DEMO_PRODUCTS) {
      const existing = await client.query('SELECT id, sell_price, tax_pct FROM products WHERE tenant_id = $1 AND sku = $2', [tenantId, p.sku]);
      if (existing.rows[0]) {
        productIds.push({ ...p, id: existing.rows[0].id });
      } else {
        const ins = await client.query(
          `INSERT INTO products (tenant_id, sku, name, unit, cost_price, sell_price, tax_pct, reorder_level, on_hand)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
          [tenantId, p.sku, p.name, p.unit, p.costPrice, p.sellPrice, p.taxPct, p.reorderLevel, p.initialStock]
        );
        await client.query(
          `INSERT INTO stock_movements (tenant_id, product_id, type, quantity, before_qty, after_qty, ref_type, user_id, note)
           VALUES ($1,$2,'PURCHASE_IN',$3,0,$3,'seed',$4,'Demo opening stock')`,
          [tenantId, ins.rows[0].id, p.initialStock, userId]
        );
        productIds.push({ ...p, id: ins.rows[0].id });
      }
    }

    const customerIds = [];
    for (const c of DEMO_CUSTOMERS) {
      const ins = await client.query(
        `INSERT INTO customers (tenant_id, name, email, phone, billing_address)
         VALUES ($1,$2,$3,$4,$5) RETURNING id`,
        [tenantId, c.name, c.email, c.phone, c.billingAddress]
      );
      customerIds.push(ins.rows[0].id);
    }

    // Generate 180 days of historical orders (deterministic-ish sales patterns)
    const now = new Date();
    let createdCount = 0;
    for (let d = 179; d >= 0; d -= 1) {
      const date = new Date(now.getTime() - d * 24 * 60 * 60 * 1000);
      const isWeekend = date.getUTCDay() === 0 || date.getUTCDay() === 6;
      const ordersToday = isWeekend ? (d % 2 === 0 ? 1 : 0) : 1 + (d % 2);

      for (let k = 0; k < ordersToday; k += 1) {
        const custId = customerIds[(d + k) % customerIds.length];
        const prod = productIds[(d + k * 2) % productIds.length];
        const qty = 2 + ((d * 3 + k) % 7);
        const subtotal = prod.sellPrice * qty;
        const tax = Number(((subtotal * prod.taxPct) / 100).toFixed(2));
        const total = Number((subtotal + tax).toFixed(2));
        const year = date.getUTCFullYear();
        const orderNo = `DEMO-${year}-${String(createdCount + 1).padStart(4, '0')}`;

        const ord = await client.query(
          `INSERT INTO orders (tenant_id, order_no, customer_id, status, subtotal, discount, tax, total, created_by, created_at, updated_at)
           VALUES ($1,$2,$3,'DELIVERED',$4,0,$5,$6,$7,$8,$8)
           ON CONFLICT (tenant_id, order_no) DO NOTHING
           RETURNING id`,
          [tenantId, orderNo, custId, subtotal, tax, total, userId, date.toISOString()]
        );
        if (ord.rows[0]) {
          await client.query(
            `INSERT INTO order_items (tenant_id, order_id, product_id, qty, unit_price, tax_pct, line_total, created_at, updated_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8)`,
            [tenantId, ord.rows[0].id, prod.id, qty, prod.sellPrice, prod.taxPct, subtotal, date.toISOString()]
          );
          createdCount += 1;
        }
      }
    }

    console.log(`Seeded ${productIds.length} demo products, ${customerIds.length} customers, and ${createdCount} historical orders.`);
  });

  await pool.end();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
