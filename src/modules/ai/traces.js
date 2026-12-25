// AI request tracing + monthly LLM budget tracking/alarms.
const { query } = require('../../config/db');
const { getAiConfig, estimateCostUsd } = require('./config');

const alarmed = new Set();

async function insertTrace(t) {
  try {
    const { rows } = await query(
      `INSERT INTO ai_traces
         (tenant_id, user_id, conversation_id, message_id, mode, provider, model, status, error_code,
          fallback_reason, steps, tools_used, tokens_in, tokens_out, cost_usd, latency_ms, grounding)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13,$14,$15,$16,$17::jsonb)
       RETURNING id`,
      [
        t.tenantId,
        t.userId || null,
        t.conversationId || null,
        t.messageId || null,
        t.mode,
        t.provider || null,
        t.model || null,
        t.status || 'ok',
        t.errorCode || null,
        t.fallbackReason || null,
        JSON.stringify(t.steps || []),
        t.toolsUsed || [],
        Math.round(t.tokensIn || 0),
        Math.round(t.tokensOut || 0),
        Number(t.costUsd || 0),
        Math.round(t.latencyMs || 0),
        t.grounding ? JSON.stringify(t.grounding) : null,
      ]
    );
    return rows[0]?.id || null;
  } catch (err) {
    console.error('[AI trace] insert failed:', err.message);
    return null;
  }
}

async function getMonthlySpendUsd(tenantId) {
  const { rows } = await query(
    `SELECT COALESCE(sum(cost_usd), 0)::float8 AS spend
       FROM ai_traces
      WHERE tenant_id = $1 AND created_at >= date_trunc('month', now())`,
    [tenantId]
  );
  return Number(rows[0]?.spend || 0);
}

// Returns { budgetUsd, spentUsd, exceeded, alarm } and logs a one-time alarm per tenant/month.
async function checkBudget(tenantId, plan) {
  const cfg = getAiConfig(plan);
  if (!cfg.budgetUsd || cfg.budgetUsd <= 0) {
    return { budgetUsd: 0, spentUsd: 0, exceeded: false, alarm: false };
  }
  const spentUsd = await getMonthlySpendUsd(tenantId);
  const ratio = spentUsd / cfg.budgetUsd;
  const key = `${tenantId}:${new Date().toISOString().slice(0, 7)}`;
  let alarm = false;
  if (ratio >= cfg.budgetAlarmRatio) {
    alarm = true;
    if (!alarmed.has(key)) {
      alarmed.add(key);
      console.warn(`[AI_BUDGET_ALARM] tenant ${tenantId} has used $${spentUsd.toFixed(4)} of $${cfg.budgetUsd} monthly AI budget`);
    }
  }
  return { budgetUsd: cfg.budgetUsd, spentUsd, exceeded: spentUsd >= cfg.budgetUsd, alarm };
}

function resetAlarmState() {
  alarmed.clear();
}

module.exports = { insertTrace, getMonthlySpendUsd, checkBudget, estimateCostUsd, resetAlarmState };
