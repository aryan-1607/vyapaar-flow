const ApiError = require('../../utils/ApiError');

// Stock badalne ka EKAKI entry point. Hamesha transaction client ke andar chalao.
// UPDATE atomic hai ("on_hand + delta >= 0"), isliye do requests ek saath last item nahi le sakti.
// Convention: quantity signed hai. Sale/Damage negative, Purchase/Return positive.
exports.applyStockChange = async (client, {
  tenantId, productId, delta, type, refType = null, refId = null, userId = null, note = null,
}) => {
  if (!Number.isInteger(delta) || delta === 0) {
    throw new ApiError(400, 'delta must be a non-zero integer', 'BAD_REQUEST');
  }
  const upd = await client.query(
    `UPDATE products SET on_hand = on_hand + $3, updated_at = now()
      WHERE id = $1 AND tenant_id = $2 AND on_hand + $3 >= 0
      RETURNING on_hand`,
    [productId, tenantId, delta]
  );
  if (!upd.rows[0]) {
    const p = await client.query('SELECT name, on_hand FROM products WHERE id = $1 AND tenant_id = $2', [productId, tenantId]);
    if (!p.rows[0]) throw new ApiError(404, 'Product not found', 'NOT_FOUND');
    throw new ApiError(409, `Insufficient stock for "${p.rows[0].name}" (available: ${p.rows[0].on_hand})`, 'INSUFFICIENT_STOCK');
  }
  const after = upd.rows[0].on_hand;
  const mv = await client.query(
    `INSERT INTO stock_movements
       (tenant_id, product_id, type, quantity, before_qty, after_qty, ref_type, ref_id, user_id, note)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [tenantId, productId, type, delta, after - delta, after, refType, refId, userId, note]
  );
  return mv.rows[0];
};
