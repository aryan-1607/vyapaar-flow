const { query } = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { likePattern } = require('../../utils/like');
const { getAiConfig, estimateCostUsd } = require('./config');
const { getProvider } = require('./providers');
const agent = require('./agent');
const legacy = require('./legacy');
const tools = require('./tools');
const usageService = require('./usage');
const traces = require('./traces');

// ------------------------------------------------------------------ conversation helpers
exports.listConversations = async (tenantId, userId, search = '') => {
  const params = [tenantId, userId];
  let where = 'tenant_id = $1 AND user_id = $2';
  if (search && String(search).trim()) {
    params.push(likePattern(String(search).trim().slice(0, 80)));
    const p = `$${params.length}`;
    where += ` AND (title ILIKE ${p} ESCAPE '\\' OR EXISTS (
      SELECT 1 FROM ai_messages m WHERE m.conversation_id = ai_conversations.id AND m.tenant_id = $1 AND m.content ILIKE ${p} ESCAPE '\\'
    ))`;
  }
  const { rows } = await query(
    `SELECT id, title, created_at, updated_at
       FROM ai_conversations
      WHERE ${where}
      ORDER BY updated_at DESC
      LIMIT 40`,
    params
  );
  return rows;
};

exports.getConversation = async (tenantId, userId, conversationId) => {
  const conv = await query(
    `SELECT id, title, created_at, updated_at
       FROM ai_conversations
      WHERE id = $1 AND tenant_id = $2 AND user_id = $3`,
    [conversationId, tenantId, userId]
  );
  if (!conv.rows[0]) throw new ApiError(404, 'Conversation not found', 'NOT_FOUND');

  const msgs = await query(
    `SELECT id, role, content, meta, feedback, feedback_comment, created_at
       FROM ai_messages
      WHERE conversation_id = $1 AND tenant_id = $2
      ORDER BY created_at ASC, id ASC`,
    [conversationId, tenantId]
  );
  return { ...conv.rows[0], messages: msgs.rows };
};

exports.renameConversation = async (tenantId, userId, conversationId, title) => {
  const { rows } = await query(
    `UPDATE ai_conversations SET title = $4, updated_at = now()
      WHERE id = $1 AND tenant_id = $2 AND user_id = $3
      RETURNING id, title, created_at, updated_at`,
    [conversationId, tenantId, userId, title]
  );
  if (!rows[0]) throw new ApiError(404, 'Conversation not found', 'NOT_FOUND');
  return rows[0];
};

exports.deleteConversation = async (tenantId, userId, conversationId) => {
  const { rows } = await query(
    `DELETE FROM ai_conversations WHERE id = $1 AND tenant_id = $2 AND user_id = $3 RETURNING id`,
    [conversationId, tenantId, userId]
  );
  if (!rows[0]) throw new ApiError(404, 'Conversation not found', 'NOT_FOUND');
  return { id: rows[0].id, deleted: true };
};

exports.setFeedback = async (tenantId, userId, messageId, { rating, comment = null }) => {
  const { rows } = await query(
    `UPDATE ai_messages m
        SET feedback = $4::text,
            feedback_comment = $5::text,
            feedback_at = CASE WHEN $4::text IS NULL THEN NULL ELSE now() END
       FROM ai_conversations c
      WHERE m.id = $1 AND m.tenant_id = $2
        AND c.id = m.conversation_id AND c.tenant_id = $2 AND c.user_id = $3
        AND m.role = 'assistant'
      RETURNING m.id, m.feedback, m.feedback_comment, m.feedback_at`,
    [messageId, tenantId, userId, rating || null, comment ? String(comment).slice(0, 500) : null]
  );
  if (!rows[0]) throw new ApiError(404, 'Message not found', 'NOT_FOUND');
  return rows[0];
};

// ------------------------------------------------------------------ engine selection
function resolveEngineStatic(cfg) {
  if (!cfg.enabled) return { engine: 'legacy', reason: 'kill_switch' };
  if (!cfg.provider) return { engine: 'legacy', reason: 'not_configured' };
  const provider = getProvider(cfg.provider);
  if (!provider) return { engine: 'legacy', reason: 'unknown_provider' };
  if (provider.name !== 'heuristic' && (!cfg.apiKey || !cfg.model)) {
    return { engine: 'legacy', reason: 'not_configured' };
  }
  return { engine: 'ai', provider };
}

async function decideEngine(tenantId, plan) {
  const cfg = getAiConfig(plan);
  const base = resolveEngineStatic(cfg);
  if (base.engine !== 'ai') return { ...base, cfg };
  const budget = await traces.checkBudget(tenantId, plan);
  if (budget.exceeded) return { engine: 'legacy', reason: 'budget_exceeded', cfg };
  return { ...base, cfg, budget };
}

exports.getUsage = async (tenantId) => {
  const ctx = await usageService.getTenantContext(tenantId);
  const cfg = getAiConfig(ctx.plan);
  const engine = resolveEngineStatic(cfg);
  return {
    used: ctx.used,
    limit: ctx.limit,
    month: ctx.month,
    mode: engine.engine === 'ai' ? 'ai' : 'legacy',
    provider: engine.engine === 'ai' ? cfg.provider : null,
    model: engine.engine === 'ai' ? cfg.model : null,
    fallbackActive: engine.engine !== 'ai',
    fallbackReason: engine.engine !== 'ai' ? engine.reason : null,
    rateLimitPerMin: cfg.rateLimitPerMin,
  };
};

function chunkText(text, wordsPerChunk = 8) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const chunks = [];
  for (let i = 0; i < words.length; i += wordsPerChunk) {
    chunks.push(`${i > 0 ? ' ' : ''}${words.slice(i, i + wordsPerChunk).join(' ')}`);
  }
  return chunks;
}

async function loadHistory(tenantId, conversationId, excludeMessageId, limit) {
  if (!limit) return [];
  const { rows } = await query(
    `SELECT role, content
       FROM ai_messages
      WHERE tenant_id = $1 AND conversation_id = $2 AND id <> $3 AND role IN ('user','assistant')
      ORDER BY created_at DESC, id DESC
      LIMIT $4`,
    [tenantId, conversationId, excludeMessageId, limit]
  );
  return rows.reverse().map((r) => ({ role: r.role, content: String(r.content || '').slice(0, 4000) }));
}

async function saveAssistantMessage({ tenantId, conversationId, content, meta, mode, provider, model, latencyMs, tokensIn, tokensOut }) {
  const { rows } = await query(
    `INSERT INTO ai_messages
       (tenant_id, conversation_id, role, content, meta, mode, provider, model, latency_ms, tokens_in, tokens_out)
     VALUES ($1,$2,'assistant',$3,$4::jsonb,$5,$6,$7,$8,$9,$10)
     RETURNING id, role, content, meta, feedback, created_at`,
    [tenantId, conversationId, content, JSON.stringify(meta || {}), mode || null, provider || null, model || null, Math.round(latencyMs || 0), Math.round(tokensIn || 0), Math.round(tokensOut || 0)]
  );
  await query('UPDATE ai_conversations SET updated_at = now() WHERE id = $1 AND tenant_id = $2', [conversationId, tenantId]);
  return rows[0];
}

function normalizeUser(userOrId) {
  if (userOrId && typeof userOrId === 'object') return userOrId;
  return { id: userOrId, role: 'manager' };
}

// Core chat orchestration. Streams events through onEvent(event, payload) when provided.
async function runChat({ tenantId, user: userInput, conversationId, message, stream, onEvent = () => {}, signal }) {
  const user = normalizeUser(userInput);
  const emit = (event, payload) => {
    try {
      onEvent(event, payload);
    } catch {
      // never let a transport error break chat processing
    }
  };

  // 1) Per-user rate limit + monthly tenant quota (atomic)
  usageService.assertRateLimit(user.id);
  const quota = await usageService.consumeQuota(tenantId);
  const startedAt = Date.now();

  // 2) Conversation + user message
  let convId = conversationId || null;
  if (convId) {
    const check = await query(
      'SELECT id FROM ai_conversations WHERE id = $1 AND tenant_id = $2 AND user_id = $3',
      [convId, tenantId, user.id]
    );
    if (!check.rowCount) throw new ApiError(404, 'Conversation not found', 'NOT_FOUND');
  } else {
    const title = String(message).trim().slice(0, 60) || 'New conversation';
    const created = await query(
      `INSERT INTO ai_conversations (tenant_id, user_id, title) VALUES ($1, $2, $3) RETURNING id`,
      [tenantId, user.id, title]
    );
    convId = created.rows[0].id;
  }
  const cleanMessage = String(message).trim();
  const userMsgRes = await query(
    `INSERT INTO ai_messages (tenant_id, conversation_id, role, content)
     VALUES ($1, $2, 'user', $3)
     RETURNING id, role, content, meta, created_at`,
    [tenantId, convId, cleanMessage]
  );
  const userMessage = userMsgRes.rows[0];

  emit('meta', { conversationId: convId, userMessage });

  const ctx = {
    tenantId,
    userId: user.id,
    role: user.role,
    currency: quota.currency,
    timezone: quota.timezone,
    plan: quota.plan,
    tenantName: quota.tenantName,
    asOf: new Date().toISOString(),
  };
  const usageOut = { used: quota.used, limit: quota.limit, month: quota.month };

  // 3) Pre-LLM deterministic guard (cross-tenant / unsafe / write intent)
  const guard = agent.preGuard(cleanMessage);
  if (guard) {
    const meta = { ...guard.meta, fallback: false, currency: ctx.currency, timezone: ctx.timezone, provider: null, model: null };
    emit('status', { stage: 'done', label: 'Built-in safety check' });
    for (const chunk of chunkText(guard.content, 12)) emit('token', { delta: chunk });
    const latencyMs = Date.now() - startedAt;
    const assistantMessage = await saveAssistantMessage({
      tenantId, conversationId: convId, content: guard.content, meta, mode: 'guard', provider: null, model: null, latencyMs,
    });
    await traces.insertTrace({
      tenantId, userId: user.id, conversationId: convId, messageId: assistantMessage.id,
      mode: 'guard', status: 'ok', toolsUsed: [], latencyMs,
    });
    emit('done', { conversationId: convId, userMessage, assistantMessage, usage: usageOut });
    return { conversationId: convId, usage: usageOut, userMessage, assistantMessage };
  }

  // 4) Engine selection: AI agent when configured + within budget, else built-in rule engine
  const decision = await decideEngine(tenantId, quota.plan);
  const cfg = decision.cfg;

  const runLegacy = async ({ fallback, reason, errorCode }) => {
    emit('status', { stage: fallback ? 'fallback' : 'legacy', label: fallback ? 'Built-in assistant (fallback)' : 'Built-in assistant' });
    let reply;
    try {
      reply = await legacy.routeQuestion(tenantId, cleanMessage, { currency: ctx.currency, timezone: ctx.timezone });
    } catch (err) {
      console.error('[AI legacy] failed:', err?.message || err);
      throw new ApiError(500, 'The assistant could not answer right now. Please try again.', 'AI_ERROR');
    }
    const meta = {
      ...(reply.meta || {}),
      mode: 'legacy',
      provider: null,
      model: null,
      fallback: Boolean(fallback),
      fallbackReason: reason || null,
      currency: ctx.currency,
      timezone: ctx.timezone,
    };
    for (const chunk of chunkText(reply.content, 10)) emit('token', { delta: chunk });
    const latencyMs = Date.now() - startedAt;
    const assistantMessage = await saveAssistantMessage({
      tenantId, conversationId: convId, content: reply.content, meta, mode: 'legacy', provider: null, model: null, latencyMs,
    });
    await traces.insertTrace({
      tenantId, userId: user.id, conversationId: convId, messageId: assistantMessage.id,
      mode: 'legacy', status: fallback ? 'fallback' : 'ok', errorCode: errorCode || null,
      fallbackReason: reason || null, toolsUsed: [], latencyMs,
    });
    emit('done', { conversationId: convId, userMessage, assistantMessage, usage: usageOut });
    return { conversationId: convId, usage: usageOut, userMessage, assistantMessage };
  };

  if (decision.engine !== 'ai') {
    return runLegacy({ fallback: true, reason: decision.reason, errorCode: null });
  }

  // 5) AI agent path. The primary provider is tried first; alternate configured providers
  // (own key + own AI_MODEL_<PROVIDER>) are tried on provider/timeout/empty failures before
  // dropping to the built-in fallback engine.
  const attempts = [{ provider: decision.provider, cfg }];
  for (const fb of cfg.fallbacks || []) {
    const fbProvider = getProvider(fb.provider);
    if (fbProvider) {
      attempts.push({
        provider: fbProvider,
        cfg: { ...cfg, provider: fb.provider, model: fb.model, apiKey: fb.apiKey, baseUrl: fb.baseUrl },
      });
    }
  }

  const history = await loadHistory(tenantId, convId, userMessage.id, cfg.historyLimit);
  let streamedContent = '';
  const trackedOnEvent = (event, payload) => {
    if (event === 'token' && payload?.delta) streamedContent += payload.delta;
    emit(event, payload);
  };

  let outcome = null;
  let lastError = null;
  let lastAttempt = attempts[0];

  try {
    for (let i = 0; i < attempts.length; i += 1) {
      const attempt = attempts[i];
      lastAttempt = attempt;
      if (i > 0) {
        streamedContent = '';
        emit('status', { stage: 'provider_fallback', label: `Trying alternate AI provider (${attempt.cfg.provider})` });
      }
      try {
        const res = await agent.runAgent({
          ctx,
          history,
          userMessage: cleanMessage,
          cfg: attempt.cfg,
          provider: attempt.provider,
          stream: Boolean(stream && attempt.cfg.streaming),
          onEvent: trackedOnEvent,
          externalSignal: signal,
        });
        outcome = { res, attempt };
        break;
      } catch (err) {
        lastError = err;
        const code = err?.code || 'PROVIDER_ERROR';
        if (code === 'ABORTED' || signal?.aborted) break;
        const retryable = ['PROVIDER_ERROR', 'TIMEOUT', 'EMPTY_ANSWER'].includes(code);
        if (!retryable || i === attempts.length - 1) break;
        console.warn(`[AI provider] ${attempt.cfg.provider} failed (${code}): ${err?.message || err}; trying next provider`);
      }
    }

    if (!outcome) throw lastError || Object.assign(new Error('AI provider failed'), { code: 'PROVIDER_ERROR' });

    const { res } = outcome;
    const latencyMs = Date.now() - startedAt;
    const meta = {
      ...res.meta,
      currency: ctx.currency,
      timezone: ctx.timezone,
      latencyMs,
    };
    const assistantMessage = await saveAssistantMessage({
      tenantId, conversationId: convId, content: res.content, meta, mode: 'ai',
      provider: res.trace.provider, model: res.trace.model, latencyMs,
      tokensIn: res.trace.tokensIn, tokensOut: res.trace.tokensOut,
    });
    const costUsd = estimateCostUsd(res.trace.model, res.trace.tokensIn, res.trace.tokensOut);
    const traceId = await traces.insertTrace({
      tenantId, userId: user.id, conversationId: convId, messageId: assistantMessage.id,
      mode: 'ai', provider: res.trace.provider, model: res.trace.model, status: 'ok',
      steps: res.trace.steps, toolsUsed: res.trace.toolsUsed,
      tokensIn: res.trace.tokensIn, tokensOut: res.trace.tokensOut, costUsd, latencyMs,
      grounding: res.trace.grounding,
    });
    if (traceId) await query('UPDATE ai_messages SET trace_id = $1 WHERE id = $2', [traceId, assistantMessage.id]);

    emit('done', { conversationId: convId, userMessage, assistantMessage, usage: usageOut });
    return { conversationId: convId, usage: usageOut, userMessage, assistantMessage };
  } catch (err) {
    const code = err?.code || 'PROVIDER_ERROR';
    const providerName = lastAttempt?.cfg?.provider || lastAttempt?.provider?.name || null;
    const modelName = lastAttempt?.cfg?.model || null;

    // Client aborted (Stop button): persist partial answer if any, no fallback.
    if (code === 'ABORTED' || signal?.aborted) {
      const partial = streamedContent.trim();
      let assistantMessage = null;
      if (partial) {
        const meta = {
          mode: 'ai', provider: providerName, model: modelName, fallback: false, aborted: true,
          tools: [], currency: ctx.currency, timezone: ctx.timezone,
        };
        assistantMessage = await saveAssistantMessage({
          tenantId, conversationId: convId, content: partial, meta, mode: 'ai',
          provider: providerName, model: modelName, latencyMs: Date.now() - startedAt,
        });
      }
      await traces.insertTrace({
        tenantId, userId: user.id, conversationId: convId, messageId: assistantMessage?.id || null,
        mode: 'ai', provider: providerName, model: modelName, status: 'aborted',
        errorCode: 'ABORTED', latencyMs: Date.now() - startedAt,
      });
      return { aborted: true, conversationId: convId, usage: usageOut, userMessage, assistantMessage };
    }

    // Provider/timeout/empty-answer failure -> built-in fallback; refund the AI query.
    const reason = code === 'TIMEOUT' ? 'timeout' : code === 'EMPTY_ANSWER' ? 'empty_answer' : 'provider_error';
    console.warn(`[AI fallback] ${reason}: ${err?.message || err}`);
    const attemptedTools = [];
    emit('fallback', {
      reason,
      message: reason === 'timeout' ? 'AI took too long — using built-in assistant.' : 'AI is unavailable — using built-in assistant.',
    });
    if (['provider_error', 'timeout', 'empty_answer'].includes(reason)) {
      try {
        await usageService.refundQuota(tenantId, quota.month);
        usageOut.used = Math.max(0, usageOut.used - 1);
      } catch {
        // ignore refund failure
      }
    }
    return runLegacy({ fallback: true, reason, errorCode: code });
  }
}

exports.sendMessage = async (tenantId, user, { conversationId, message }) => {
  return runChat({ tenantId, user, conversationId: conversationId || null, message, stream: false });
};

exports.sendMessageStream = async (tenantId, user, { conversationId, message }, { onEvent, signal } = {}) => {
  return runChat({ tenantId, user, conversationId: conversationId || null, message, stream: true, onEvent, signal });
};

// Exported for tests / callers that used the legacy helpers directly.
exports._legacy = legacy;
exports._runChat = runChat;
exports._tools = tools;
