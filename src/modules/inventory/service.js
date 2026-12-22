const { query, withTransaction } = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { applyStockChange } = require('./stock');
const { likePattern } = require('../../utils/like');

exports.adjust = async (tenantId, userId, { productId, type, delta, note }) => {
  if (type === 'PURCHASE_IN' && delta < 0) throw new ApiError(400, 'PURCHASE_IN needs a positive delta', 'VALIDATION_ERROR');
  if (type === 'DAMAGE' && delta > 0) throw new ApiError(400, 'DAMAGE needs a negative delta', 'VALIDATION_ERROR');

  return withTransaction(async (client) => {
    const movement = await applyStockChange(client, {
      tenantId, productId, delta, type, refType: 'adjustment', userId, note,
    });
    return { movement, onHand: movement.after_qty };
  });
};

exports.movements = async (tenantId, { productId, type, search, page, limit }) => {
  const params = [tenantId];
  let where = 'm.tenant_id = $1';
  if (productId) { params.push(productId); where += ` AND m.product_id = $${params.length}`; }
  if (type) { params.push(type); where += ` AND m.type = $${params.length}`; }
  if (search) {
    const cleaned = String(search).trim();
    params.push(likePattern(cleaned));
    const pIdx = params.length;
    const conditions = [
      `p.name ILIKE $${pIdx} ESCAPE '\\'`,
      `p.sku ILIKE $${pIdx} ESCAPE '\\'`,
      `m.type ILIKE $${pIdx} ESCAPE '\\'`,
      `m.note ILIKE $${pIdx} ESCAPE '\\'`,
      `u.name ILIKE $${pIdx} ESCAPE '\\'`,
      `m.quantity::text ILIKE $${pIdx} ESCAPE '\\'`,
      `m.before_qty::text ILIKE $${pIdx} ESCAPE '\\'`,
      `m.after_qty::text ILIKE $${pIdx} ESCAPE '\\'`,
      `to_char(m.created_at, 'DD Mon YYYY HH24:MI YYYY-MM-DD') ILIKE $${pIdx} ESCAPE '\\'`,
    ];
    where += ` AND (${conditions.join(' OR ')})`;
  }
  const total = (
    await query(
      `SELECT count(*)::int AS n
         FROM stock_movements m
         JOIN products p ON p.id = m.product_id AND p.tenant_id = m.tenant_id
         LEFT JOIN users u ON u.id = m.user_id AND u.tenant_id = m.tenant_id
        WHERE ${where}`,
      params
    )
  ).rows[0].n;
  params.push(limit, (page - 1) * limit);
  const { rows } = await query(
    `SELECT m.*, p.sku, p.name AS product_name, u.name AS user_name
       FROM stock_movements m
       JOIN products p ON p.id = m.product_id AND p.tenant_id = m.tenant_id
       LEFT JOIN users u ON u.id = m.user_id AND u.tenant_id = m.tenant_id
      WHERE ${where}
      ORDER BY m.created_at DESC, m.id
      LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  return { items: rows, page, limit, total };
};

exports.lowStock = async (tenantId) => {
  const { rows } = await query(
    `SELECT id, sku, name, on_hand, reorder_level
       FROM products
      WHERE tenant_id = $1 AND status = 'active' AND on_hand <= reorder_level
      ORDER BY (on_hand - reorder_level), name`,
    [tenantId]
  );
  return rows;
};

// F19: Uncapped server-side inventory summary across ALL active products
exports.summary = async (tenantId) => {
  const { rows } = await query(
    `SELECT
       count(*)::int AS total_products,
       COALESCE(sum(on_hand), 0)::int AS total_units,
       COALESCE(sum(on_hand * cost_price), 0) AS stock_value,
       count(*) FILTER (WHERE on_hand <= reorder_level)::int AS low_count,
       count(*) FILTER (WHERE on_hand <= 0)::int AS out_count
     FROM products
    WHERE tenant_id = $1 AND status = 'active'`,
    [tenantId]
  );
  const r = rows[0] || {};
  return {
    totalProducts: Number(r.total_products || 0),
    totalUnits: Number(r.total_units || 0),
    stockValue: Number(r.stock_value || 0),
    lowCount: Number(r.low_count || 0),
    outCount: Number(r.out_count || 0),
  };
};
