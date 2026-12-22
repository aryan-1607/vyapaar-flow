const { query } = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { updateById } = require('../../utils/sql');
const { likePattern } = require('../../utils/like');

const COLUMNS = {
  name: 'name', email: 'email', phone: 'phone', billingAddress: 'billing_address',
  shippingAddress: 'shipping_address', taxId: 'tax_id', notes: 'notes',
};

exports.create = async (tenantId, d) => {
  const { rows } = await query(
    `INSERT INTO customers (tenant_id, name, email, phone, billing_address, shipping_address, tax_id, notes)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [tenantId, d.name, d.email || null, d.phone || null, d.billingAddress || null,
      d.shippingAddress || null, d.taxId || null, d.notes || null]
  );
  return rows[0];
};

exports.list = async (tenantId, { search, page, limit }) => {
  const params = [tenantId];
  let where = 'tenant_id = $1';
  if (search) {
    params.push(likePattern(search));
    const pIdx = params.length;
    where += ` AND (
      name ILIKE $${pIdx} ESCAPE '\\'
      OR email ILIKE $${pIdx} ESCAPE '\\'
      OR phone ILIKE $${pIdx} ESCAPE '\\'
      OR tax_id ILIKE $${pIdx} ESCAPE '\\'
      OR billing_address ILIKE $${pIdx} ESCAPE '\\'
      OR shipping_address ILIKE $${pIdx} ESCAPE '\\'
    )`;
  }
  const total = (await query(`SELECT count(*)::int AS n FROM customers WHERE ${where}`, params)).rows[0].n;
  params.push(limit, (page - 1) * limit);
  const { rows } = await query(
    `SELECT * FROM customers WHERE ${where} ORDER BY created_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  return { items: rows, page, limit, total };
};

exports.getById = async (tenantId, id) => {
  const c = await query('SELECT * FROM customers WHERE id = $1 AND tenant_id = $2', [id, tenantId]);
  if (!c.rows[0]) throw new ApiError(404, 'Customer not found', 'NOT_FOUND');
  // Cancelled/Returned orders spend mein count nahi hote
  const s = await query(
    `SELECT count(*)::int AS order_count,
            COALESCE(sum(total) FILTER (WHERE status NOT IN ('CANCELLED','RETURNED')), 0) AS total_spend,
            max(created_at) AS last_order_at
       FROM orders WHERE tenant_id = $1 AND customer_id = $2`,
    [tenantId, id]
  );
  return { ...c.rows[0], ...s.rows[0] };
};

exports.update = (tenantId, id, data) =>
  updateById('customers', tenantId, id, data, COLUMNS, 'Customer not found');

exports.remove = async (tenantId, id) => {
  // Orders wala customer: FK error (23503) -> error handler 409 bana dega
  const { rows } = await query('DELETE FROM customers WHERE id = $1 AND tenant_id = $2 RETURNING id', [id, tenantId]);
  if (!rows[0]) throw new ApiError(404, 'Customer not found', 'NOT_FOUND');
  return { id: rows[0].id, deleted: true };
};
