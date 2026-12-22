const router = require('express').Router();
const Joi = require('joi');
const auth = require('../../middlewares/auth');
const tenant = require('../../middlewares/tenant');
const authorize = require('../../middlewares/rbac');
const validate = require('../../middlewares/validate');
const asyncHandler = require('../../utils/asyncHandler');
const service = require('./service');

router.use(auth, tenant);

const adjustSchema = Joi.object({
  productId: Joi.string().guid().lowercase().required(),
  type: Joi.string().valid('ADJUSTMENT', 'PURCHASE_IN', 'DAMAGE').default('ADJUSTMENT'),
  delta: Joi.number().integer().invalid(0).required(),
  note: Joi.string().trim().min(3).max(500).required(), // reason ke bina adjustment nahi
});

const movementsSchema = Joi.object({
  productId: Joi.string().guid().lowercase(),
  type: Joi.string().valid('PURCHASE_IN', 'SALE_OUT', 'ADJUSTMENT', 'RETURN_IN', 'RETURN_OUT', 'TRANSFER', 'DAMAGE'),
  search: Joi.string().trim().allow(''),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
});

router.post('/adjust', authorize('owner', 'admin', 'manager'), validate(adjustSchema), asyncHandler(async (req, res) => {
  const data = await service.adjust(req.tenantId, req.user.id, req.body);
  res.status(201).json({ success: true, data });
}));

router.get('/movements', validate(movementsSchema, 'query'), asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.movements(req.tenantId, req.query) });
}));

router.get('/summary', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.summary(req.tenantId) });
}));

router.get('/low-stock', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.lowStock(req.tenantId) });
}));

module.exports = router;
