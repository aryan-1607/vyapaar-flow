// AI configuration is resolved from environment variables at call time so that
// model tiers, quotas, kill switch and budget limits can be changed without code edits
// (and without restarting for kill switch / rate limit flags).

function bool(name, def = false) {
  const v = process.env[name];
  if (v === undefined || v === '') return def;
  return String(v).toLowerCase() === 'true' || v === '1';
}

function int(name, def, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const n = Number(process.env[name]);
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function num(name, def) {
  const n = Number(process.env[name]);
  return Number.isFinite(n) ? n : def;
}

function planKey(plan) {
  return String(plan || 'free').trim().toUpperCase().replace(/[^A-Z0-9]/g, '_') || 'FREE';
}

// Kill switch: AI_ENABLED=false forces the built-in rule engine for every request.
function isAiEnabled() {
  return !(String(process.env.AI_ENABLED ?? 'true').toLowerCase() === 'false' || process.env.AI_ENABLED === '0');
}

// Free / low-cost OpenAI-compatible gateways. Each one speaks the same Chat Completions
// protocol as OpenAI (tools + streaming), so only the default base URL differs.
// Model names are never hardcoded: set AI_MODEL (and optional AI_MODEL_<PLAN>).
const OPENAI_COMPATIBLE = {
  openrouter: 'https://openrouter.ai/api/v1',
  groq: 'https://api.groq.com/openai/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/openai',
  deepseek: 'https://api.deepseek.com/v1',
  together: 'https://api.together.xyz/v1',
  cerebras: 'https://api.cerebras.ai/v1',
  mistral: 'https://api.mistral.ai/v1',
  ollama: 'http://localhost:11434/v1',
};

// API key env names tried in order for a provider (e.g. GEMINI_API_KEY then GOOGLE_API_KEY).
function providerKeyNames(provider) {
  const p = String(provider || '').trim().toLowerCase();
  if (!p) return [];
  const up = p.toUpperCase().replace(/[^A-Z0-9]/g, '_');
  const names = [`${up}_API_KEY`];
  if (p === 'openai') names.push('OPENAI_API_KEY');
  if (p === 'gemini') names.push('GOOGLE_API_KEY', 'GOOGLE_GENERATIVE_AI_API_KEY');
  if (p === 'openrouter') names.push('OR_API_KEY');
  return names;
}

function providerApiKey(provider) {
  for (const name of providerKeyNames(provider)) {
    const v = process.env[name];
    if (v && String(v).trim()) return String(v).trim();
  }
  return '';
}

// Free-tier gateways we auto-detect (all OpenAI-compatible). Anthropic is explicit only.
// Master plan order: Groq (primary) -> Gemini (secondary) -> OpenRouter (last LLM fallback).
const AUTO_DETECT_ORDER = ['groq', 'gemini', 'openrouter', 'deepseek', 'together', 'cerebras', 'mistral'];
// Default order used when AI_FALLBACK_PROVIDERS is not set: try the other configured providers
// (with their own AI_MODEL_<PROVIDER>) when the primary fails.
const FALLBACK_ORDER = ['groq', 'gemini', 'openrouter', 'anthropic', 'deepseek', 'together', 'cerebras', 'mistral', 'openai'];

function providerSlug(provider) {
  return String(provider || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
}

// Per-provider model env: AI_MODEL_<PROVIDER> (e.g. AI_MODEL_GEMINI, AI_MODEL_GROQ, AI_MODEL_OPENROUTER).
// Non-primary (fallback) providers must set their own model so the generic AI_MODEL, which belongs
// to the primary provider, is never sent to a different gateway.
function providerModelFor(provider, plan, allowGeneric = true) {
  const slug = providerSlug(provider);
  if (slug) {
    const specific = process.env[`AI_MODEL_${slug.toUpperCase()}`];
    if (specific && specific.trim()) return specific.trim();
  }
  if (!allowGeneric) return '';
  const planSpecific = process.env[`AI_MODEL_${planKey(plan)}`];
  if (planSpecific && planSpecific.trim()) return planSpecific.trim();
  const generic = process.env.AI_MODEL;
  return generic && generic.trim() ? generic.trim() : '';
}

// Task-based model tiers: router | plan | narrate | digest | title | vision
// Env format: AI_MODEL_<PROVIDER>_<TASK> -> AI_MODEL_<TASK> -> providerModelFor(provider, plan)
function getModelForTask(provider, task, plan, allowGeneric = true) {
  const slug = providerSlug(provider);
  const t = String(task || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '_');
  if (slug && t) {
    const specific = process.env[`AI_MODEL_${slug.toUpperCase()}_${t}`];
    if (specific && specific.trim()) return specific.trim();
  }
  if (t) {
    const taskModel = process.env[`AI_MODEL_${t}`];
    if (taskModel && taskModel.trim()) return taskModel.trim();
  }
  return providerModelFor(provider, plan, allowGeneric);
}

// Explicit provider selection. When unset, pick the first provider that has a key and a model
// (a provider with its own AI_MODEL_<PROVIDER> wins, then auto-detect order); OpenAI with
// OPENAI_API_KEY keeps its historical priority. With no key at all the legacy engine answers.
function getProviderName(plan) {
  const explicit = String(process.env.AI_PROVIDER || '').trim().toLowerCase();
  if (explicit) return explicit;
  if (process.env.OPENAI_API_KEY || process.env.AI_API_KEY) return 'openai';
  for (const name of AUTO_DETECT_ORDER) {
    if (providerApiKey(name) && providerModelFor(name, plan, false)) return name;
  }
  if (providerApiKey('anthropic') && providerModelFor('anthropic', plan, false)) return 'anthropic';
  for (const name of AUTO_DETECT_ORDER) {
    if (providerApiKey(name)) return name;
  }
  return '';
}

// Model tiers are configured via env: AI_MODEL_<PROVIDER> -> AI_MODEL_<PLAN> -> AI_MODEL.
// No model name is hardcoded here.
function getModelForPlan(plan) {
  return providerModelFor(getProviderName(plan), plan, true);
}

function buildProviderConfig(provider, plan, { primary = false } = {}) {
  const p = providerSlug(provider);
  const up = p.toUpperCase();
  const model = providerModelFor(p, plan, primary);
  const apiKey =
    p === 'heuristic'
      ? ''
      : providerApiKey(p) || (primary ? String(process.env.AI_API_KEY || '').trim() : '');
  const defaultBaseUrl =
    p === 'openai'
      ? 'https://api.openai.com/v1'
      : p === 'anthropic'
        ? 'https://api.anthropic.com'
        : OPENAI_COMPATIBLE[p] || '';
  const providerBase = up ? process.env[`${up}_BASE_URL`] : '';
  const baseUrl = providerBase || (primary ? process.env.AI_BASE_URL : '') || defaultBaseUrl || '';
  return {
    provider: p,
    model,
    apiKey: String(apiKey || '').trim(),
    baseUrl: String(baseUrl).replace(/\/+$/, ''),
  };
}

// Ordered list of providers to try for a request. The first entry is the primary provider;
// following entries are alternate providers that have both a key and their own
// AI_MODEL_<PROVIDER>. Override the order with AI_FALLBACK_PROVIDERS=groq,gemini (empty = auto).
function getProviderChain(plan) {
  const primaryName = getProviderName(plan);
  if (!primaryName) return [];
  const primary = buildProviderConfig(primaryName, plan, { primary: true });
  const chain = [primary];
  if (primaryName === 'heuristic') return chain;

  let extra;
  const raw = String(process.env.AI_FALLBACK_PROVIDERS || '').trim();
  if (raw) {
    extra = raw.split(',').map((s) => providerSlug(s)).filter(Boolean);
  } else {
    extra = FALLBACK_ORDER;
  }
  const known = new Set(['openai', 'anthropic', 'heuristic', ...Object.keys(OPENAI_COMPATIBLE)]);
  const seen = new Set([primaryName]);
  for (const name of extra) {
    if (seen.has(name) || name === 'heuristic' || !known.has(name)) continue;
    seen.add(name);
    if (!providerApiKey(name)) continue;
    if (!providerModelFor(name, plan, false)) continue;
    chain.push(buildProviderConfig(name, plan, { primary: false }));
  }
  return chain;
}

function getProviderConfig(plan) {
  const chain = getProviderChain(plan);
  const primary = chain[0] || { provider: '', model: getModelForPlan(plan), apiKey: '', baseUrl: '' };
  return {
    ...primary,
    fallbacks: chain.slice(1),
  };
}

// Quota per plan: env AI_QUOTA_<PLAN> wins; otherwise fall back to the tenant's stored ai_queries_limit.
function getPlanQuotaOverride(plan) {
  const key = `AI_QUOTA_${planKey(plan)}`;
  if (process.env[key] === undefined || process.env[key] === '') return null;
  const n = Number(process.env[key]);
  return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : null;
}

// Monthly LLM budget per plan in USD. 0 means "no budget cap".
function getPlanBudgetUsd(plan) {
  const specific = process.env[`AI_BUDGET_USD_${planKey(plan)}`];
  if (specific !== undefined && specific !== '') return Math.max(0, Number(specific) || 0);
  return Math.max(0, num('AI_BUDGET_MONTHLY_USD', 0));
}

function getModelPricing(model) {
  // Optional JSON map: AI_MODEL_PRICES={"gpt-4o-mini":{"in":0.15,"out":0.6}} (USD per 1M tokens)
  try {
    if (process.env.AI_MODEL_PRICES) {
      const map = JSON.parse(process.env.AI_MODEL_PRICES);
      const p = map && model ? map[model] : null;
      if (p) return { inPerM: Number(p.in) || 0, outPerM: Number(p.out) || 0 };
    }
  } catch {
    // ignore malformed pricing json
  }
  return {
    inPerM: Math.max(0, num('AI_PRICE_IN_PER_M', 0)),
    outPerM: Math.max(0, num('AI_PRICE_OUT_PER_M', 0)),
  };
}

function estimateCostUsd(model, tokensIn, tokensOut) {
  const p = getModelPricing(model);
  return (Number(tokensIn || 0) / 1e6) * p.inPerM + (Number(tokensOut || 0) / 1e6) * p.outPerM;
}

function getAiConfig(plan) {
  const providerConfig = getProviderConfig(plan);
  return {
    enabled: isAiEnabled(),
    ...providerConfig,
    maxSteps: int('AI_MAX_STEPS', 6, 2, 12),
    timeoutMs: int('AI_TIMEOUT_MS', 30000, 1000, 120000),
    maxOutputTokens: int('AI_MAX_OUTPUT_TOKENS', 700, 64, 4096),
    temperature: num('AI_TEMPERATURE', 0.1),
    historyLimit: int('AI_HISTORY_LIMIT', 8, 0, 40),
    toolResultMaxRows: int('AI_TOOL_RESULT_MAX_ROWS', 10, 1, 50),
    toolCacheTtlMs: int('AI_TOOL_CACHE_TTL_MS', 60000, 0, 3600000),
    rateLimitPerMin: int('AI_RATE_LIMIT_PER_MIN', 10, 1, 600),
    budgetUsd: getPlanBudgetUsd(plan),
    budgetAlarmRatio: Math.min(1, Math.max(0.1, num('AI_BUDGET_ALARM_RATIO', 0.8))),
    streaming: !(process.env.AI_STREAMING === 'false' || process.env.AI_STREAMING === '0'),
    promptCacheKey: bool('AI_PROMPT_CACHE_KEY', false),
    maxTokensParam: process.env.AI_MAX_TOKENS_PARAM || 'max_tokens',
  };
}

module.exports = {
  OPENAI_COMPATIBLE,
  AUTO_DETECT_ORDER,
  FALLBACK_ORDER,
  providerKeyNames,
  providerApiKey,
  providerModelFor,
  getModelForTask,
  isAiEnabled,
  getProviderName,
  getModelForPlan,
  getProviderChain,
  getProviderConfig,
  getPlanQuotaOverride,
  getPlanBudgetUsd,
  getModelPricing,
  estimateCostUsd,
  getAiConfig,
  planKey,
};
