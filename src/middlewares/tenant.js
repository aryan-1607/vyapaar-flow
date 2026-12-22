const env = require('../config/env');
const { query } = require('../config/db');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

// auth ke baad chalta hai: user + tenant abhi bhi active hain? Role DB se fresh leta hai
// aur token_version check karta hai (password/role/deactivate badalne par purane tokens turant invalid).
module.exports = asyncHandler(async (req, _res, next) => {
  const { rows } = await query(
    `SELECT u.role, u.is_active, u.token_version, u.email_verified, t.status, t.slug
       FROM users u JOIN tenants t ON t.id = u.tenant_id
      WHERE u.id = $1 AND u.tenant_id = $2`,
    [req.user.id, req.tenantId]
  );
  const row = rows[0];
  if (!row) throw new ApiError(401, 'User not found', 'UNAUTHORIZED');
  // TEST=false: immediately block access to vf-test-* demo companies
  if (!env.testMode && String(row.slug || '').startsWith('vf-test-')) {
    throw new ApiError(403, 'Test demo companies are disabled (TEST=false).', 'TEST_MODE_DISABLED');
  }
  if (!row.is_active) throw new ApiError(401, 'User is deactivated', 'UNAUTHORIZED');
  if (row.status !== 'active') throw new ApiError(403, 'Organization is not active', 'TENANT_INACTIVE');

  // F8: Invalidate tokens signed before password change / role change / logout-all
  if (req.user.tokenVersion !== undefined && Number(row.token_version) !== Number(req.user.tokenVersion)) {
    throw new ApiError(401, 'Session expired. Please sign in again.', 'UNAUTHORIZED');
  }

  req.user.role = row.role;
  req.user.emailVerified = Boolean(row.email_verified);
  next();
});
