const router = require('express').Router();
const Joi = require('joi');
const auth = require('../../middlewares/auth');
const tenant = require('../../middlewares/tenant');
const authorize = require('../../middlewares/rbac');
const validate = require('../../middlewares/validate');
const asyncHandler = require('../../utils/asyncHandler');
const service = require('./service');

router.use(auth, tenant);

const optStr = (max) => Joi.string().trim().allow('', null).max(max);

const createSchema = Joi.object({
  name: Joi.string().trim().min(1).max(200).required(),
  email: Joi.string().trim().lowercase().email().allow('', null),
  phone: optStr(30),
  billingAddress: optStr(500),
  shippingAddress: optStr(500),
  taxId: optStr(50),
  notes: optStr(2000),
});

// PATCH: koi default nahi
const updateSchema = Joi.object({
  name: Joi.string().trim().min(1).max(200),
  email: Joi.string().trim().lowercase().email().allow('', null),
  phone: optStr(30),
  billingAddress: optStr(500),
  shippingAddress: optStr(500),
  taxId: optStr(50),
  notes: optStr(2000),
}).min(1);

const listSchema = Joi.object({
  search: Joi.string().trim().allow(''),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
});

const EDIT = ['owner', 'admin', 'manager', 'staff'];
const DELETE = ['owner', 'admin', 'manager'];

router.get('/', validate(listSchema, 'query'), asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.list(req.tenantId, req.query) });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.getById(req.tenantId, req.params.id) });
}));

router.post('/', authorize(...EDIT), validate(createSchema), asyncHandler(async (req, res) => {
  res.status(201).json({ success: true, data: await service.create(req.tenantId, req.body) });
}));

router.patch('/:id', authorize(...EDIT), validate(updateSchema), asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.update(req.tenantId, req.params.id, req.body) });
}));

router.delete('/:id', authorize(...DELETE), asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.remove(req.tenantId, req.params.id) });
}));

module.exports = router;
