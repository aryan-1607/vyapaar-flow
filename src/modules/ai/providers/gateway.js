// LLM Gateway helpers: Retry-After parsing, per-provider circuit breaker,
// and header-based rate-limit tracking (in-memory, safe for free-tier caps).

const DEFAULT_FAILURE_THRESHOLD = 3;
const DEFAULT_COOLDOWN_MS = 60_000;
const MAX_RETRY_AFTER_MS = 30_000;

const circuits = new Map(); // provider -> { failures, openUntil, lastError }
const rateLimits = new Map(); // provider -> { remainingRequests, remainingTokens, resetAt, updatedAt, count429, countErrors, totalRequests }

function parseRetryAfterMs(headerValue) {
  if (!headerValue) return 0;
  const raw = String(headerValue).trim();
  if (!raw) return 0;
  if (/^\d+(\.\d+)?$/.test(raw)) {
    return Math.min(MAX_RETRY_AFTER_MS, Math.max(0, Math.round(Number(raw) * 1000)));
  }
  const ts = Date.parse(raw);
  if (Number.isFinite(ts)) {
    return Math.min(MAX_RETRY_AFTER_MS, Math.max(0, ts - Date.now()));
  }
  return 0;
}

function getCircuitConfig() {
  const threshold = Number(process.env.AI_CIRCUIT_FAILURE_THRESHOLD);
  const cooldownMs = Number(process.env.AI_CIRCUIT_COOLDOWN_MS);
  return {
    threshold: Number.isFinite(threshold) && threshold >= 1 ? Math.trunc(threshold) : DEFAULT_FAILURE_THRESHOLD,
    cooldownMs: Number.isFinite(cooldownMs) && cooldownMs >= 1000 ? Math.trunc(cooldownMs) : DEFAULT_COOLDOWN_MS,
  };
}

function isCircuitOpen(provider) {
  const p = String(provider || '').trim().toLowerCase();
  const state = circuits.get(p);
  if (!state || !state.openUntil) return false;
  if (Date.now() >= state.openUntil) {
    state.openUntil = 0;
    state.failures = 0;
    return false;
  }
  return true;
}

function recordSuccess(provider) {
  const p = String(provider || '').trim().toLowerCase();
  circuits.set(p, { failures: 0, openUntil: 0, lastError: null });
  const rl = rateLimits.get(p) || { count429: 0, countErrors: 0, totalRequests: 0 };
  rl.totalRequests += 1;
  rl.updatedAt = Date.now();
  rateLimits.set(p, rl);
}

function recordFailure(provider, err) {
  const p = String(provider || '').trim().toLowerCase();
  const { threshold, cooldownMs } = getCircuitConfig();
  const prev = circuits.get(p) || { failures: 0, openUntil: 0, lastError: null };
  const failures = prev.failures + 1;
  const retryMs = Number(err?.retryAfterMs || 0);
  const openUntil = failures >= threshold ? Date.now() + Math.max(cooldownMs, retryMs) : prev.openUntil;
  circuits.set(p, {
    failures,
    openUntil,
    lastError: err?.code || err?.message || 'ERROR',
  });

  const rl = rateLimits.get(p) || { count429: 0, countErrors: 0, totalRequests: 0 };
  rl.totalRequests += 1;
  rl.countErrors += 1;
  if (err?.status === 429) rl.count429 += 1;
  rl.updatedAt = Date.now();
  rateLimits.set(p, rl);
}

function readHeader(headers, name) {
  if (!headers) return null;
  if (typeof headers.get === 'function') return headers.get(name);
  return headers[name] || headers[name.toLowerCase()] || null;
}

function updateRateLimits(provider, headers) {
  if (!headers) return;
  const p = String(provider || '').trim().toLowerCase();
  const remReq = readHeader(headers, 'x-ratelimit-remaining-requests');
  const remTok = readHeader(headers, 'x-ratelimit-remaining-tokens');
  const resetReq = readHeader(headers, 'x-ratelimit-reset-requests');
  const state = rateLimits.get(p) || { count429: 0, countErrors: 0, totalRequests: 0 };
  if (remReq !== null && remReq !== '') {
    const n = Number(remReq);
    if (Number.isFinite(n)) state.remainingRequests = n;
  }
  if (remTok !== null && remTok !== '') {
    const n = Number(remTok);
    if (Number.isFinite(n)) state.remainingTokens = n;
  }
  if (resetReq) state.resetAt = String(resetReq);
  state.updatedAt = Date.now();
  rateLimits.set(p, state);
}

function isNearRateLimit(provider) {
  const p = String(provider || '').trim().toLowerCase();
  const state = rateLimits.get(p);
  if (!state) return false;
  if (state.remainingRequests !== undefined && state.remainingRequests <= 0) return true;
  if (state.remainingTokens !== undefined && state.remainingTokens < 200) return true;
  return false;
}

function getProviderStats() {
  const out = {};
  const providers = new Set([...circuits.keys(), ...rateLimits.keys()]);
  for (const p of providers) {
    out[p] = {
      circuit: circuits.get(p) || { failures: 0, openUntil: 0, lastError: null },
      circuitOpen: isCircuitOpen(p),
      limits: rateLimits.get(p) || { count429: 0, countErrors: 0, totalRequests: 0 },
    };
  }
  return out;
}

function resetGatewayState() {
  circuits.clear();
  rateLimits.clear();
}

module.exports = {
  parseRetryAfterMs,
  isCircuitOpen,
  recordSuccess,
  recordFailure,
  updateRateLimits,
  isNearRateLimit,
  getProviderStats,
  resetGatewayState,
};
