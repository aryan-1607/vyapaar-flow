const router = require('express').Router();
const Joi = require('joi');
const auth = require('../../middlewares/auth');
const tenant = require('../../middlewares/tenant');
const authorize = require('../../middlewares/rbac');
const validate = require('../../middlewares/validate');
const asyncHandler = require('../../utils/asyncHandler');
const { MAX_DISCOUNT } = require('../../utils/constants');
const service = require('./service');

router.use(auth, tenant);

const createSchema = Joi.object({
  customerId: Joi.string().guid().lowercase().allow(null),
  items: Joi.array().min(1).max(100).items(Joi.object({
    productId: Joi.string().guid().lowercase().required(),
    qty: Joi.number().integer().min(1).max(100000).required(),
  })).required(),
  discount: Joi.number().min(0).max(MAX_DISCOUNT).default(0), // flat amount
});

const statusSchema = Joi.object({
  status: Joi.string().valid('CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED').required(),
});

const listSchema = Joi.object({
  status: Joi.string().valid('DRAFT', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED'),
  customerId: Joi.string().guid().lowercase(),
  search: Joi.string().trim().allow(''),
  from: Joi.date().iso(),
  to: Joi.date().iso().when('from', {
    is: Joi.exist(),
    then: Joi.date().iso().min(Joi.ref('from')).messages({
      'date.min': '"from" date cannot be after "to" date',
    }),
  }),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
});

router.get('/', validate(listSchema, 'query'), asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.list(req.tenantId, req.query) });
}));

router.get('/:id/invoice', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.getInvoice(req.tenantId, req.params.id) });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.getById(req.tenantId, req.params.id) });
}));

router.post('/', authorize('owner', 'admin', 'manager', 'staff'), validate(createSchema), asyncHandler(async (req, res) => {
  const data = await service.create(req.tenantId, req.user.id, req.body);
  res.status(201).json({ success: true, data });
}));

router.patch('/:id/status', authorize('owner', 'admin', 'manager'), validate(statusSchema), asyncHandler(async (req, res) => {
  const data = await service.updateStatus(req.tenantId, req.user.id, req.params.id, req.body.status);
  res.json({ success: true, data });
}));

module.exports = router;
