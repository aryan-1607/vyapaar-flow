const router = require('express').Router();
const Joi = require('joi');
const auth = require('../../middlewares/auth');
const tenant = require('../../middlewares/tenant');
const authorize = require('../../middlewares/rbac');
const validate = require('../../middlewares/validate');
const asyncHandler = require('../../utils/asyncHandler');
const forecastService = require('./forecast');
const chatService = require('./chat');

// Role-wise access table: AI Insights & Chat are for owner, admin, manager only.
router.use(auth, tenant, authorize('owner', 'admin', 'manager'));

const forecastQuerySchema = Joi.object({
  productId: Joi.string().guid().lowercase().required(),
  horizon: Joi.number().valid(7, 14, 30).default(14),
});

const chatBodySchema = Joi.object({
  conversationId: Joi.string().guid().lowercase().allow(null, ''),
  message: Joi.string().trim().min(1).max(1000).required(),
});

// N2: Insights & Forecasting
router.get('/products', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await forecastService.listProducts(req.tenantId, String(req.query.search || '').trim()) });
}));

router.get('/forecast', validate(forecastQuerySchema, 'query'), asyncHandler(async (req, res) => {
  res.json({
    success: true,
    data: await forecastService.forecast(req.tenantId, req.query.productId, req.query.horizon),
  });
}));

router.get('/reorder-suggestions', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await forecastService.reorderSuggestions(req.tenantId) });
}));

router.get('/anomalies', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await forecastService.anomalies(req.tenantId) });
}));

// N3: AI Assistant Chat
router.get('/usage', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await chatService.getUsage(req.tenantId) });
}));

router.get('/conversations', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await chatService.listConversations(req.tenantId, req.user.id) });
}));

router.get('/conversations/:id', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await chatService.getConversation(req.tenantId, req.user.id, req.params.id) });
}));

router.delete('/conversations/:id', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await chatService.deleteConversation(req.tenantId, req.user.id, req.params.id) });
}));

router.post('/chat', validate(chatBodySchema), asyncHandler(async (req, res) => {
  const payload = {
    conversationId: req.body.conversationId || null,
    message: req.body.message,
  };
  res.json({ success: true, data: await chatService.sendMessage(req.tenantId, req.user.id, payload) });
}));

module.exports = router;
