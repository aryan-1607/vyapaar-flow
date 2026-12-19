const jwt = require('jsonwebtoken');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');

// JWT verify karke req.user aur req.tenantId set karta hai.
// tenant_id SIRF token se aata hai, kabhi body/query/params se nahi.
module.exports = function auth(req, _res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return next(new ApiError(401, 'Missing bearer token', 'UNAUTHORIZED'));
  try {
    const p = jwt.verify(token, env.jwtSecret);
    req.user = { id: p.sub, role: p.role, tokenVersion: p.tv };
    req.tenantId = p.tid;
    next();
  } catch {
    next(new ApiError(401, 'Invalid or expired token', 'UNAUTHORIZED'));
  }
};
