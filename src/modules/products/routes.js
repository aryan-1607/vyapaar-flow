const router = require('express').Router();
const Joi = require('joi');
const auth = require('../../middlewares/auth');
const tenant = require('../../middlewares/tenant');
const authorize = require('../../middlewares/rbac');
const validate = require('../../middlewares/validate');
const asyncHandler = require('../../utils/asyncHandler');
const { MAX_UNIT_PRICE } = require('../../utils/constants');
const service = require('./service');

router.use(auth, tenant);

const createSchema = Joi.object({
  sku: Joi.string().trim().min(1).max(64).required(),
  name: Joi.string().trim().min(1).max(200).required(),
  description: Joi.string().allow('', null).max(2000),
  unit: Joi.string().valid('pcs', 'kg', 'box').default('pcs'),
  costPrice: Joi.number().min(0).max(MAX_UNIT_PRICE).default(0),
  sellPrice: Joi.number().min(0).max(MAX_UNIT_PRICE).default(0),
  taxPct: Joi.number().min(0).max(100).default(0),
  reorderLevel: Joi.number().integer().min(0).max(10000000).default(0),
});

// PATCH schema: koi .default() nahi (warna partial update purani values reset kar dega).
// on_hand yahan nahi hai -> stripUnknown use hata dega. Stock sirf inventory module se badalta hai.
const updateSchema = Joi.object({
  sku: Joi.string().trim().min(1).max(64),
  name: Joi.string().trim().min(1).max(200),
  description: Joi.string().allow('', null).max(2000),
  unit: Joi.string().valid('pcs', 'kg', 'box'),
  costPrice: Joi.number().min(0).max(MAX_UNIT_PRICE),
  sellPrice: Joi.number().min(0).max(MAX_UNIT_PRICE),
  taxPct: Joi.number().min(0).max(100),
  reorderLevel: Joi.number().integer().min(0).max(10000000),
  status: Joi.string().valid('active', 'archived'),
}).min(1);

const listSchema = Joi.object({
  search: Joi.string().trim().allow(''),
  status: Joi.string().valid('active', 'archived', 'all').default('active'),
  lowStock: Joi.boolean().default(false),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
});

const WRITE = ['owner', 'admin', 'manager'];

router.get('/', validate(listSchema, 'query'), asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.list(req.tenantId, req.query) });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.getById(req.tenantId, req.params.id) });
}));

router.post('/', authorize(...WRITE), validate(createSchema), asyncHandler(async (req, res) => {
  res.status(201).json({ success: true, data: await service.create(req.tenantId, req.body) });
}));

router.patch('/:id', authorize(...WRITE), validate(updateSchema), asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.update(req.tenantId, req.params.id, req.body) });
}));

router.delete('/:id', authorize(...WRITE), asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.archive(req.tenantId, req.params.id) });
}));

module.exports = router;
