const router = require('express').Router();
const auth = require('../../middlewares/auth');
const tenant = require('../../middlewares/tenant');
const asyncHandler = require('../../utils/asyncHandler');
const service = require('./service');

router.use(auth, tenant);

router.get('/summary', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.summary(req.tenantId) });
}));

module.exports = router;
