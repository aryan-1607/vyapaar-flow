const { query } = require('../config/db');
const ApiError = require('./ApiError');

// Partial update helper. `table` aur `columnMap` hamesha code se aate hain (user input se kabhi nahi);
// values hamesha $n params se jaati hain.
exports.updateById = async (table, tenantId, id, data, columnMap, notFoundMsg = 'Not found') => {
  const sets = [];
  const params = [];
  for (const [key, col] of Object.entries(columnMap)) {
    if (data[key] !== undefined) {
      params.push(data[key]);
      sets.push(`${col} = $${params.length}`);
    }
  }
  if (!sets.length) throw new ApiError(400, 'Nothing to update', 'VALIDATION_ERROR');
  params.push(id, tenantId);
  const { rows } = await query(
    `UPDATE ${table} SET ${sets.join(', ')}, updated_at = now()
      WHERE id = $${params.length - 1} AND tenant_id = $${params.length} RETURNING *`,
    params
  );
  if (!rows[0]) throw new ApiError(404, notFoundMsg, 'NOT_FOUND');
  return rows[0];
};
