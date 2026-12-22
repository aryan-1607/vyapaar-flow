const { query } = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { updateById } = require('../../utils/sql');
const { likePattern } = require('../../utils/like');

// RULE: har query mein tenant_id filter. tenantId hamesha req.tenantId (JWT) se aata hai.

const COLUMNS = {
  sku: 'sku', name: 'name', description: 'description', unit: 'unit',
  costPrice: 'cost_price', sellPrice: 'sell_price', taxPct: 'tax_pct',
  reorderLevel: 'reorder_level', status: 'status',
};

exports.create = async (tenantId, d) => {
  const { rows } = await query(
    `INSERT INTO products (tenant_id, sku, name, description, unit, cost_price, sell_price, tax_pct, reorder_level)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [tenantId, d.sku, d.name, d.description || null, d.unit, d.costPrice, d.sellPrice, d.taxPct, d.reorderLevel]
  );
  return rows[0];
};

exports.list = async (tenantId, { search, status, lowStock, page, limit }) => {
  const params = [tenantId];
  let where = 'tenant_id = $1';
  if (status !== 'all') {
    params.push(status);
    where += ` AND status = $${params.length}`;
  }
  if (lowStock) where += ' AND on_hand <= reorder_level';
  if (search) {
    const cleaned = String(search).trim();
    const numericCandidate = cleaned.replace(/[₹$€£,\s]/g, '');
    const isNum = /^-?\d+(\.\d+)?$/.test(numericCandidate);

    params.push(likePattern(cleaned));
    const pIdx = params.length;

    const stockLabelExpr = `CASE WHEN on_hand <= 0 THEN 'Out of stock' WHEN on_hand <= reorder_level THEN 'Low stock' ELSE 'In stock' END`;
    const conditions = [
      `name ILIKE $${pIdx} ESCAPE '\\'`,
      `sku ILIKE $${pIdx} ESCAPE '\\'`,
      `sell_price::text ILIKE $${pIdx} ESCAPE '\\'`,
      `on_hand::text ILIKE $${pIdx} ESCAPE '\\'`,
      `(on_hand::text || ' ' || unit) ILIKE $${pIdx} ESCAPE '\\'`,
      `${stockLabelExpr} ILIKE $${pIdx} ESCAPE '\\'`,
      `status ILIKE $${pIdx} ESCAPE '\\'`,
    ];

    if (isNum) {
      const numVal = Number(numericCandidate);
      if (Number.isFinite(numVal) && Math.abs(numVal) <= 100000000) {
        params.push(numVal);
        const nIdx = params.length;
        conditions.push(`sell_price = $${nIdx}`, `on_hand = $${nIdx}`);
      }
    }

    where += ` AND (${conditions.join(' OR ')})`;
  }
  const total = (await query(`SELECT count(*)::int AS n FROM products WHERE ${where}`, params)).rows[0].n;
  params.push(limit, (page - 1) * limit);
  const { rows } = await query(
    `SELECT * FROM products WHERE ${where} ORDER BY created_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  return { items: rows, page, limit, total };
};

exports.getById = async (tenantId, id) => {
  const { rows } = await query('SELECT * FROM products WHERE id = $1 AND tenant_id = $2', [id, tenantId]);
  if (!rows[0]) throw new ApiError(404, 'Product not found', 'NOT_FOUND');
  return rows[0];
};

exports.update = (tenantId, id, data) =>
  updateById('products', tenantId, id, data, COLUMNS, 'Product not found');

// Soft delete: purane orders is product ko refer karte hain, isliye hard delete nahi.
exports.archive = (tenantId, id) =>
  updateById('products', tenantId, id, { status: 'archived' }, COLUMNS, 'Product not found');
