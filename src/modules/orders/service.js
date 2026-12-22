const { query, withTransaction } = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { applyStockChange } = require('../inventory/stock');
const { likePattern } = require('../../utils/like');
const { MAX_ORDER_TOTAL_PAISE, isValidTimezone } = require('../../utils/constants');
const { amountInWords } = require('../../utils/money');

// Paise (integer) mein calculate, floating point nahi.
const toPaise = (n) => Math.round(Number(n) * 100);
const fromPaise = (p) => (p / 100).toFixed(2);

const TRANSITIONS = {
  CONFIRMED: ['PROCESSING', 'CANCELLED'],
  PROCESSING: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED', 'CANCELLED'],
  DELIVERED: ['RETURNED'],
  CANCELLED: [],
  RETURNED: [],
};

function currentYearInTz(tz) {
  const safeTz = isValidTimezone(tz) ? tz : 'UTC';
  try {
    return Number(new Intl.DateTimeFormat('en-US', { timeZone: safeTz, year: 'numeric' }).format(new Date()));
  } catch {
    return new Date().getUTCFullYear();
  }
}

exports.getById = async (tenantId, id) => {
  const o = await query(
    `SELECT o.*, c.name AS customer_name
       FROM orders o
       LEFT JOIN customers c ON c.id = o.customer_id AND c.tenant_id = o.tenant_id
      WHERE o.id = $1 AND o.tenant_id = $2`,
    [id, tenantId]
  );
  if (!o.rows[0]) throw new ApiError(404, 'Order not found', 'NOT_FOUND');

  const items = await query(
    `SELECT oi.id, oi.product_id, p.sku, p.name, oi.qty, oi.unit_price, oi.tax_pct, oi.line_total
       FROM order_items oi
       JOIN products p ON p.id = oi.product_id AND p.tenant_id = oi.tenant_id
      WHERE oi.order_id = $1 AND oi.tenant_id = $2
      ORDER BY oi.created_at, oi.id`,
    [id, tenantId]
  );
  const history = await query(
    `SELECT h.from_status, h.to_status, h.created_at, h.user_id, u.name AS user_name
       FROM order_status_history h
       LEFT JOIN users u ON u.id = h.user_id AND u.tenant_id = h.tenant_id
      WHERE h.order_id = $1 AND h.tenant_id = $2
      ORDER BY h.created_at, h.id`,
    [id, tenantId]
  );
  return { ...o.rows[0], items: items.rows, history: history.rows };
};

// N1: Full invoice payload using immutable price/tax snapshots + company & customer info
exports.getInvoice = async (tenantId, id) => {
  const order = await exports.getById(tenantId, id);
  const [tenantRes, customerRes] = await Promise.all([
    query(
      `SELECT name, legal_name, address_line1, address_line2, city, state, postal_code, country,
              tax_id, website, currency, timezone
         FROM tenants
        WHERE id = $1`,
      [tenantId]
    ),
    order.customer_id
      ? query(
          `SELECT name, email, phone, billing_address, shipping_address, tax_id
             FROM customers
            WHERE id = $1 AND tenant_id = $2`,
          [order.customer_id, tenantId]
        )
      : Promise.resolve({ rows: [] }),
  ]);

  const t = tenantRes.rows[0] || {};
  const customer = order.customer_snapshot || customerRes.rows[0] || null;
  const currency = t.currency || 'INR';

  // Tax rate breakup
  const taxBuckets = new Map();
  for (const item of order.items) {
    const rate = Number(item.tax_pct || 0);
    const linePaise = toPaise(item.line_total);
    const taxPaise = Math.round((linePaise * rate) / 100);
    const existing = taxBuckets.get(rate) || { rate, taxable: 0, tax: 0 };
    existing.taxable += linePaise;
    existing.tax += taxPaise;
    taxBuckets.set(rate, existing);
  }
  const taxBreakup = [...taxBuckets.values()]
    .sort((a, b) => a.rate - b.rate)
    .map((b) => ({
      rate: b.rate,
      taxableAmount: Number(fromPaise(b.taxable)),
      taxAmount: Number(fromPaise(b.tax)),
    }));

  return {
    invoiceNo: order.order_no,
    issuedAt: order.created_at,
    status: order.status,
    paymentStatus: order.payment_status,
    currency,
    timezone: t.timezone || 'Asia/Kolkata',
    company: {
      name: t.name || 'Workspace',
      legalName: t.legal_name || '',
      addressLine1: t.address_line1 || '',
      addressLine2: t.address_line2 || '',
      city: t.city || '',
      state: t.state || '',
      postalCode: t.postal_code || '',
      country: t.country || '',
      taxId: t.tax_id || '',
      website: t.website || '',
    },
    customer: customer
      ? {
          name: customer.name || 'Walk-in Customer',
          email: customer.email || '',
          phone: customer.phone || '',
          billingAddress: customer.billing_address || customer.billingAddress || '',
          shippingAddress: customer.shipping_address || customer.shippingAddress || '',
          taxId: customer.tax_id || customer.taxId || '',
        }
      : {
          name: 'Walk-in Customer',
          email: '',
          phone: '',
          billingAddress: '',
          shippingAddress: '',
          taxId: '',
        },
    items: order.items,
    taxBreakup,
    subtotal: Number(order.subtotal),
    discount: Number(order.discount),
    tax: Number(order.tax),
    total: Number(order.total),
    amountInWords: amountInWords(order.total, currency),
    isCancelledOrReturned: order.status === 'CANCELLED' || order.status === 'RETURNED',
    watermark: order.status === 'CANCELLED' ? 'CANCELLED' : order.status === 'RETURNED' ? 'RETURNED' : null,
  };
};

exports.create = async (tenantId, userId, { customerId, items, discount }) => {
  // Same product do baar aaye to qty jod do
  const merged = new Map();
  for (const it of items) merged.set(it.productId, (merged.get(it.productId) || 0) + it.qty);
  const productIds = [...merged.keys()].sort(); // fixed lock order -> no deadlock
  const discountPaise = toPaise(discount || 0);

  if (!Number.isSafeInteger(discountPaise) || discountPaise < 0 || discountPaise > MAX_ORDER_TOTAL_PAISE) {
    throw new ApiError(400, 'Discount is out of allowed range', 'VALIDATION_ERROR');
  }

  const orderId = await withTransaction(async (client) => {
    // 1. F12: Per-tenant order number with yearly counter reset
    const tenantLock = await client.query(
      'SELECT order_seq, order_seq_year, timezone FROM tenants WHERE id = $1 FOR UPDATE',
      [tenantId]
    );
    const tRow = tenantLock.rows[0];
    const currentYear = currentYearInTz(tRow?.timezone);
    const nextSeq = Number(tRow?.order_seq_year) === currentYear ? Number(tRow?.order_seq || 0) + 1 : 1;
    await client.query(
      'UPDATE tenants SET order_seq = $2, order_seq_year = $3 WHERE id = $1',
      [tenantId, nextSeq, currentYear]
    );
    const orderNo = `ORD-${currentYear}-${String(nextSeq).padStart(4, '0')}`;

    // 2. Customer must belong to same tenant (snapshot details for immutable invoices)
    let customerSnapshot = null;
    if (customerId) {
      const c = await client.query(
        'SELECT name, email, phone, billing_address, shipping_address, tax_id FROM customers WHERE id = $1 AND tenant_id = $2',
        [customerId, tenantId]
      );
      if (!c.rowCount) throw new ApiError(404, 'Customer not found', 'NOT_FOUND');
      customerSnapshot = c.rows[0];
    }

    // 3. Products lock (sorted) + validate
    const pr = await client.query(
      `SELECT id, sku, name, sell_price, tax_pct, on_hand, status
         FROM products
        WHERE tenant_id = $1 AND id = ANY($2::uuid[])
        ORDER BY id FOR UPDATE`,
      [tenantId, productIds]
    );
    if (pr.rows.length !== productIds.length) throw new ApiError(404, 'Product not found', 'NOT_FOUND');
    for (const p of pr.rows) {
      const qty = merged.get(p.id);
      if (p.status !== 'active') throw new ApiError(409, `Product "${p.name}" is archived`, 'PRODUCT_ARCHIVED');
      if (p.on_hand < qty) {
        throw new ApiError(409, `Insufficient stock for "${p.name}" (available: ${p.on_hand})`, 'INSUFFICIENT_STOCK');
      }
    }

    // 4. F10: Totals (paise) with explicit overflow protection
    let subtotal = 0;
    let tax = 0;
    const lines = pr.rows.map((p) => {
      const qty = merged.get(p.id);
      const unit = toPaise(p.sell_price);
      const lineTotal = unit * qty;
      if (!Number.isSafeInteger(lineTotal) || lineTotal > MAX_ORDER_TOTAL_PAISE) {
        throw new ApiError(400, `Line total for "${p.name}" exceeds maximum allowed order amount`, 'VALIDATION_ERROR');
      }
      const lineTax = Math.round((lineTotal * Number(p.tax_pct)) / 100);
      subtotal += lineTotal;
      tax += lineTax;
      if (subtotal > MAX_ORDER_TOTAL_PAISE || tax > MAX_ORDER_TOTAL_PAISE) {
        throw new ApiError(400, 'Order amount exceeds maximum allowed limit', 'VALIDATION_ERROR');
      }
      return { product: p, qty, unit, lineTotal };
    });

    if (discountPaise > subtotal) throw new ApiError(400, 'Discount cannot exceed subtotal', 'VALIDATION_ERROR');
    const total = subtotal - discountPaise + tax;
    if (!Number.isSafeInteger(total) || total > MAX_ORDER_TOTAL_PAISE) {
      throw new ApiError(400, 'Order total exceeds maximum allowed limit', 'VALIDATION_ERROR');
    }

    // 5. Order
    const ord = await client.query(
      `INSERT INTO orders (tenant_id, order_no, customer_id, customer_snapshot, status, subtotal, discount, tax, total, created_by)
       VALUES ($1,$2,$3,$4,'CONFIRMED',$5,$6,$7,$8,$9) RETURNING id`,
      [
        tenantId,
        orderNo,
        customerId || null,
        customerSnapshot ? JSON.stringify(customerSnapshot) : null,
        fromPaise(subtotal),
        fromPaise(discountPaise),
        fromPaise(tax),
        fromPaise(total),
        userId,
      ]
    );
    const oid = ord.rows[0].id;

    // 6. Items (price snapshot) + stock out + ledger
    for (const l of lines) {
      await client.query(
        `INSERT INTO order_items (tenant_id, order_id, product_id, qty, unit_price, tax_pct, line_total)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [tenantId, oid, l.product.id, l.qty, fromPaise(l.unit), l.product.tax_pct, fromPaise(l.lineTotal)]
      );
      await applyStockChange(client, {
        tenantId, productId: l.product.id, delta: -l.qty, type: 'SALE_OUT',
        refType: 'order', refId: oid, userId, note: orderNo,
      });
    }

    // 7. History
    await client.query(
      `INSERT INTO order_status_history (tenant_id, order_id, from_status, to_status, user_id)
       VALUES ($1,$2,NULL,'CONFIRMED',$3)`,
      [tenantId, oid, userId]
    );
    return oid;
  });

  return exports.getById(tenantId, orderId);
};

exports.updateStatus = async (tenantId, userId, id, newStatus) => {
  await withTransaction(async (client) => {
    const o = await client.query('SELECT id, order_no, status FROM orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE', [id, tenantId]);
    if (!o.rows[0]) throw new ApiError(404, 'Order not found', 'NOT_FOUND');
    const order = o.rows[0];

    if (!(TRANSITIONS[order.status] || []).includes(newStatus)) {
      throw new ApiError(409, `Cannot change order from ${order.status} to ${newStatus}`, 'INVALID_TRANSITION');
    }

    if (newStatus === 'CANCELLED' || newStatus === 'RETURNED') {
      const items = await client.query(
        'SELECT product_id, qty FROM order_items WHERE order_id = $1 AND tenant_id = $2 ORDER BY product_id',
        [id, tenantId]
      );
      for (const it of items.rows) {
        await applyStockChange(client, {
          tenantId, productId: it.product_id, delta: it.qty, type: 'RETURN_IN',
          refType: 'order', refId: id, userId, note: `${order.order_no} ${newStatus}`,
        });
      }
    }

    await client.query('UPDATE orders SET status = $3, updated_at = now() WHERE id = $1 AND tenant_id = $2', [id, tenantId, newStatus]);
    await client.query(
      `INSERT INTO order_status_history (tenant_id, order_id, from_status, to_status, user_id)
       VALUES ($1,$2,$3,$4,$5)`,
      [tenantId, id, order.status, newStatus, userId]
    );
  });
  return exports.getById(tenantId, id);
};

exports.list = async (tenantId, { status, customerId, search, from, to, page, limit }) => {
  const params = [tenantId];
  let where = 'o.tenant_id = $1';
  if (status) { params.push(status); where += ` AND o.status = $${params.length}`; }
  if (customerId) { params.push(customerId); where += ` AND o.customer_id = $${params.length}`; }
  if (search) {
    const cleaned = String(search).trim();
    const numericCandidate = cleaned.replace(/[₹$€£,\s]/g, '');
    const isNum = /^-?\d+(\.\d+)?$/.test(numericCandidate);

    params.push(likePattern(cleaned));
    const pIdx = params.length;

    const conditions = [
      `o.order_no ILIKE $${pIdx} ESCAPE '\\'`,
      `COALESCE(c.name, 'Walk-in') ILIKE $${pIdx} ESCAPE '\\'`,
      `o.status ILIKE $${pIdx} ESCAPE '\\'`,
      `o.total::text ILIKE $${pIdx} ESCAPE '\\'`,
      `to_char(o.created_at, 'DD Mon YYYY HH24:MI YYYY-MM-DD') ILIKE $${pIdx} ESCAPE '\\'`,
    ];

    if (isNum) {
      const numVal = Number(numericCandidate);
      if (Number.isFinite(numVal) && Math.abs(numVal) <= 1000000000) {
        params.push(numVal);
        conditions.push(`o.total = $${params.length}`);
      }
    }

    where += ` AND (${conditions.join(' OR ')})`;
  }
  if (from) { params.push(from); where += ` AND o.created_at >= $${params.length}`; }
  if (to) { params.push(to); where += ` AND o.created_at <= $${params.length}`; }

  const total = (
    await query(
      `SELECT count(*)::int AS n
         FROM orders o
         LEFT JOIN customers c ON c.id = o.customer_id AND c.tenant_id = o.tenant_id
        WHERE ${where}`,
      params
    )
  ).rows[0].n;
  params.push(limit, (page - 1) * limit);
  const { rows } = await query(
    `SELECT o.*, c.name AS customer_name
       FROM orders o
       LEFT JOIN customers c ON c.id = o.customer_id AND c.tenant_id = o.tenant_id
      WHERE ${where}
      ORDER BY o.created_at DESC, o.id
      LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  return { items: rows, page, limit, total };
};
