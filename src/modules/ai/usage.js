const { query } = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { isValidTimezone } = require('../../utils/constants');
const { getPlanQuotaOverride, getAiConfig } = require('./config');

function currentMonthKey() {
  return new Date().toISOString().slice(0, 7); // YYYY-MM (UTC)
}

async function getTenantContext(tenantId) {
  const { rows } = await query(
    'SELECT id, name, plan, currency, timezone, ai_queries_used, ai_queries_month, ai_queries_limit FROM tenants WHERE id = $1',
    [tenantId]
  );
  if (!rows[0]) throw new ApiError(404, 'Workspace not found', 'NOT_FOUND');
  const t = rows[0];
  const override = getPlanQuotaOverride(t.plan);
  const limit = override !== null ? override : Number(t.ai_queries_limit || 20);
  return {
    tenantId: t.id,
    tenantName: t.name,
    plan: t.plan,
    currency: t.currency || 'INR',
    timezone: isValidTimezone(t.timezone) ? t.timezone : 'UTC',
    used: t.ai_queries_month === currentMonthKey() ? Number(t.ai_queries_used || 0) : 0,
    limit,
    month: currentMonthKey(),
  };
}

// Atomically consumes one query from the tenant's monthly quota.
async function consumeQuota(tenantId) {
  const ctx = await getTenantContext(tenantId);
  if (ctx.used >= ctx.limit) {
    throw new ApiError(
      429,
      `You have reached your monthly limit of ${ctx.limit} AI queries. Upgrade your plan to continue.`,
      'AI_QUOTA_EXCEEDED'
    );
  }
  const month = ctx.month;
  const { rows } = await query(
    `UPDATE tenants
        SET ai_queries_used = CASE WHEN ai_queries_month = $2 THEN ai_queries_used + 1 ELSE 1 END,
            ai_queries_month = $2,
            updated_at = now()
      WHERE id = $1
        AND (CASE WHEN ai_queries_month = $2 THEN ai_queries_used ELSE 0 END) < $3
     RETURNING ai_queries_used`,
    [tenantId, month, ctx.limit]
  );
  if (!rows[0]) {
    throw new ApiError(
      429,
      `You have reached your monthly limit of ${ctx.limit} AI queries. Upgrade your plan to continue.`,
      'AI_QUOTA_EXCEEDED'
    );
  }
  return { ...ctx, used: Number(rows[0].ai_queries_used) };
}

// Refund one query (e.g. provider failed and fallback handled the request).
async function refundQuota(tenantId, month) {
  await query(
    `UPDATE tenants SET ai_queries_used = GREATEST(ai_queries_used - 1, 0), updated_at = now()
      WHERE id = $1 AND ai_queries_month = $2`,
    [tenantId, month]
  );
}

// ------------------------------------------------------------------ per-user rate limit (in-memory, fixed 60s window)
const rateBuckets = new Map();

function checkRateLimit(userId, now = Date.now()) {
  const limit = getAiConfig().rateLimitPerMin;
  const key = String(userId || 'anonymous');
  const windowMs = 60 * 1000;
  let bucket = rateBuckets.get(key);
  if (!bucket || now >= bucket.resetAt) {
    bucket = { count: 0, resetAt: now + windowMs };
    rateBuckets.set(key, bucket);
  }
  if (bucket.count >= limit) {
    return { allowed: false, limit, retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
  }
  bucket.count += 1;
  return { allowed: true, limit, remaining: limit - bucket.count };
}

// Periodic cleanup (unref so tests exit cleanly)
const cleanup = setInterval(() => {
  const now = Date.now();
  for (const [k, b] of rateBuckets.entries()) if (now >= b.resetAt) rateBuckets.delete(k);
}, 5 * 60 * 1000);
if (typeof cleanup.unref === 'function') cleanup.unref();

function resetRateLimits() {
  rateBuckets.clear();
}

function assertRateLimit(userId) {
  const res = checkRateLimit(userId);
  if (!res.allowed) {
    const err = new ApiError(
      429,
      `You are sending messages too quickly. Please wait ${res.retryAfterSeconds} seconds and try again.`,
      'AI_RATE_LIMITED'
    );
    err.retryAfterSeconds = res.retryAfterSeconds;
    throw err;
  }
}

module.exports = {
  currentMonthKey,
  getTenantContext,
  consumeQuota,
  refundQuota,
  checkRateLimit,
  assertRateLimit,
  resetRateLimits,
};
