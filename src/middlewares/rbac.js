const ApiError = require('../utils/ApiError');

// authorize('owner','admin','manager')
module.exports = (...allowed) => (req, _res, next) => {
  if (!req.user || !allowed.includes(req.user.role)) {
    return next(new ApiError(403, 'You do not have permission to do this', 'FORBIDDEN'));
  }
  next();
};
