const router = require('express').Router();
const Joi = require('joi');
const auth = require('../../middlewares/auth');
const tenant = require('../../middlewares/tenant');
const authorize = require('../../middlewares/rbac');
const validate = require('../../middlewares/validate');
const asyncHandler = require('../../utils/asyncHandler');
const forecastService = require('./forecast');
const chatService = require('./chat');
const insightsService = require('./insights');
const documentsService = require('./documents');
const actionsService = require('./actions');
const settingsService = require('./settings');
const usageService = require('./usage');
const { PERIOD_KEYS } = require('./periods');

// Role-wise access table: AI Insights & Chat are for owner, admin, manager only.
router.use(auth, tenant, authorize('owner', 'admin', 'manager'));

const forecastQuerySchema = Joi.object({
  productId: Joi.string().guid().lowercase().required(),
  horizon: Joi.number().valid(7, 14, 30).default(14),
});

const chatBodySchema = Joi.object({
  conversationId: Joi.string().guid().lowercase().allow(null, ''),
  message: Joi.string().trim().min(1).max(2000).required(),
});

const listQuerySchema = Joi.object({
  search: Joi.string().trim().max(80).allow(''),
});

const renameSchema = Joi.object({
  title: Joi.string().trim().min(1).max(80).required(),
});

const feedbackSchema = Joi.object({
  rating: Joi.string().valid('up', 'down').allow(null).required(),
  comment: Joi.string().trim().max(500).allow(null, ''),
});

const whyQuerySchema = Joi.object({
  metric: Joi.string().valid('revenue', 'orders', 'avg_order_value').default('revenue'),
  periodA: Joi.string().valid(...PERIOD_KEYS).default('this_month'),
  periodB: Joi.string().valid(...PERIOD_KEYS).default('last_month'),
});

const extractDocumentSchema = Joi.object({
  filename: Joi.string().trim().min(1).max(200).required(),
  mimeType: Joi.string().valid(...documentsService.ALLOWED_MIME).required(),
  dataBase64: Joi.string().max(8_000_000).allow('', null),
  text: Joi.string().max(documentsService.MAX_TEXT).allow('', null),
});

const reviewedItemSchema = Joi.object({
  name: Joi.string().trim().max(200).allow('', null),
  sku: Joi.string().trim().max(80).allow('', null),
  productId: Joi.string().guid().lowercase().allow(null),
  qty: Joi.number().min(0).max(100000).required(),
  unitPrice: Joi.number().min(0).max(100000000).allow(null),
  taxPct: Joi.number().min(0).max(100).allow(null),
  lineTotal: Joi.number().min(0).max(1000000000).allow(null),
}).unknown(true);

const confirmDocumentSchema = Joi.object({
  action: Joi.string().valid('receive_stock', 'create_order', 'save_only').required(),
  reviewed: Joi.object({
    docType: Joi.string().valid('purchase_bill', 'sales_invoice', 'other'),
    invoiceNo: Joi.string().trim().max(100).allow(null, ''),
    date: Joi.string().trim().max(20).allow(null, ''),
    supplier: Joi.string().trim().max(160).allow(null, ''),
    customer: Joi.string().trim().max(160).allow(null, ''),
    customerId: Joi.string().guid().lowercase().allow(null, ''),
    gstin: Joi.string().trim().max(30).allow(null, ''),
    notes: Joi.string().trim().max(500).allow(null, ''),
    lineItems: Joi.array().max(200).items(reviewedItemSchema),
    totals: Joi.object({
      subtotal: Joi.number().allow(null),
      discount: Joi.number().allow(null),
      tax: Joi.number().allow(null),
      total: Joi.number().allow(null),
    }).unknown(true),
  }).unknown(true).required(),
});

const discardDocumentSchema = Joi.object({
  reason: Joi.string().trim().max(300).allow(null, ''),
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

// Phase 5: proactive workspace digest + "why did it change?" driver analysis
router.get('/digest', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await insightsService.digest(req.tenantId, req.user.role) });
}));

router.get('/why', validate(whyQuerySchema, 'query'), asyncHandler(async (req, res) => {
  const ctx = await insightsService.buildContext(req.tenantId, req.user.role);
  res.json({
    success: true,
    data: await insightsService.explainChange(ctx, {
      metric: req.query.metric,
      periodA: req.query.periodA,
      periodB: req.query.periodB,
    }),
  });
}));

// Phase 6: document / vision bill extraction with human review
router.get('/documents', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await documentsService.listDocuments(req.tenantId, req.user.id) });
}));

router.post('/documents/extract', validate(extractDocumentSchema), asyncHandler(async (req, res) => {
  usageService.assertRateLimit(req.user.id);
  res.status(201).json({
    success: true,
    data: await documentsService.extractDocument(req.tenantId, req.user.id, req.body),
  });
}));

router.get('/documents/:id', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await documentsService.getDocument(req.tenantId, req.user.id, req.params.id) });
}));

router.post('/documents/:id/confirm', validate(confirmDocumentSchema), asyncHandler(async (req, res) => {
  res.json({
    success: true,
    data: await documentsService.confirmDocument(req.tenantId, req.user.id, req.params.id, req.body),
  });
}));

router.post('/documents/:id/discard', validate(discardDocumentSchema), asyncHandler(async (req, res) => {
  res.json({
    success: true,
    data: await documentsService.discardDocument(req.tenantId, req.user.id, req.params.id, req.body || {}),
  });
}));

// M5: Safe Actions (propose-and-confirm lifecycle)
router.get('/actions', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await actionsService.listPendingActions(req.tenantId) });
}));

router.post('/actions/:id/confirm', asyncHandler(async (req, res) => {
  res.json({
    success: true,
    data: await actionsService.confirmAction(req.tenantId, req.user, req.params.id, {
      resultRef: req.body?.resultRef || null,
    }),
  });
}));

router.post('/actions/:id/reject', asyncHandler(async (req, res) => {
  res.json({
    success: true,
    data: await actionsService.rejectAction(req.tenantId, req.user, req.params.id, {
      reason: req.body?.reason || null,
    }),
  });
}));

// Tenant AI settings (consent switch, digest opt-in, pseudonymization, quota)
router.get('/settings', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await settingsService.getTenantAiSettings(req.tenantId) });
}));

router.patch('/settings', authorize('owner', 'admin'), asyncHandler(async (req, res) => {
  res.json({ success: true, data: await settingsService.updateTenantAiSettings(req.tenantId, req.body || {}) });
}));

// N3: AI Assistant Chat
router.get('/usage', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await chatService.getUsage(req.tenantId) });
}));

router.get('/conversations', validate(listQuerySchema, 'query'), asyncHandler(async (req, res) => {
  res.json({
    success: true,
    data: await chatService.listConversations(req.tenantId, req.user.id, req.query.search || ''),
  });
}));

router.get('/conversations/:id', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await chatService.getConversation(req.tenantId, req.user.id, req.params.id) });
}));

router.patch('/conversations/:id', validate(renameSchema), asyncHandler(async (req, res) => {
  res.json({
    success: true,
    data: await chatService.renameConversation(req.tenantId, req.user.id, req.params.id, req.body.title),
  });
}));

router.delete('/conversations/:id', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await chatService.deleteConversation(req.tenantId, req.user.id, req.params.id) });
}));

router.post('/messages/:id/feedback', validate(feedbackSchema), asyncHandler(async (req, res) => {
  res.json({
    success: true,
    data: await chatService.setFeedback(req.tenantId, req.user.id, req.params.id, {
      rating: req.body.rating,
      comment: req.body.comment || null,
    }),
  });
}));

// Standard non-streaming chat (compatibility + eval/tests)
router.post('/chat', validate(chatBodySchema), asyncHandler(async (req, res) => {
  const payload = {
    conversationId: req.body.conversationId || null,
    message: req.body.message,
  };
  res.json({ success: true, data: await chatService.sendMessage(req.tenantId, req.user, payload) });
}));

// Streaming chat over Server-Sent Events.
// Events: meta, status, tool_start, tool_end, token, fallback, done, error
router.post('/chat/stream', validate(chatBodySchema), async (req, res, next) => {
  const ac = new AbortController();
  let ended = false;
  let heartbeat = null;

  const send = (event, payload) => {
    if (ended || res.writableEnded) return;
    if (!res.headersSent) {
      res.status(200);
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      if (typeof res.flushHeaders === 'function') res.flushHeaders();
      heartbeat = setInterval(() => {
        if (!ended && !res.writableEnded) res.write(': ping\n\n');
      }, 15000);
      if (heartbeat.unref) heartbeat.unref();
    }
    res.write(`event: ${event}\ndata: ${JSON.stringify(payload ?? {})}\n\n`);
  };

  res.on('close', () => {
    if (!res.writableEnded) {
      ended = true;
      ac.abort();
    }
  });

  try {
    await chatService.sendMessageStream(
      req.tenantId,
      req.user,
      { conversationId: req.body.conversationId || null, message: req.body.message },
      { onEvent: send, signal: ac.signal }
    );
    if (heartbeat) clearInterval(heartbeat);
    if (!ended && !res.writableEnded) res.end();
  } catch (err) {
    if (heartbeat) clearInterval(heartbeat);
    if (!res.headersSent) {
      res.removeHeader('Content-Type');
      res.removeHeader('Cache-Control');
      res.removeHeader('Connection');
      res.removeHeader('X-Accel-Buffering');
      return next(err);
    }
    send('error', {
      code: err.code || 'AI_ERROR',
      message: err.status && err.status < 500 ? err.message : 'The assistant could not answer right now. Please try again.',
    });
    return res.end();
  }
});

module.exports = router;
