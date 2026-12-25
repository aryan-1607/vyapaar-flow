// Strict-schema, tenant-scoped, read-only tool registry.
// All handlers receive tenantId only from the authenticated server context (never from LLM args).
const { getAiConfig } = require('../config');

const tools = new Map();
const cache = new Map(); // key -> { expiresAt, value }
const CACHE_MAX = 300;

function register(tool) {
  if (!tool || !tool.name || typeof tool.handler !== 'function') {
    throw new Error('Invalid AI tool definition');
  }
  tools.set(tool.name, tool);
}

function getTool(name) {
  return tools.get(name) || null;
}

function roleAllowed(tool, role) {
  const allowed = tool.roles || ['owner', 'admin', 'manager'];
  return allowed.includes(role);
}

function listForRole(role) {
  return [...tools.values()].filter((t) => roleAllowed(t, role));
}

function toProviderTools(role) {
  return listForRole(role).map((t) => ({
    name: t.name,
    description: t.description,
    parameters: t.parameters,
  }));
}

// ------------------------------------------------------------------ arg validation
function validateArgs(schema, rawArgs) {
  const args = rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs) ? rawArgs : {};
  const out = {};
  const props = schema.properties || {};
  const errors = [];

  if (schema.additionalProperties === false) {
    for (const k of Object.keys(args)) {
      if (!props[k]) errors.push(`Unknown argument "${k}"`);
    }
  }
  for (const req of schema.required || []) {
    if (args[req] === undefined || args[req] === null || args[req] === '') {
      // allow default instead of required
      if (props[req]?.default !== undefined) out[req] = props[req].default;
      else errors.push(`Missing required argument "${req}"`);
    }
  }
  for (const [key, def] of Object.entries(props)) {
    let val = args[key];
    if (val === undefined || val === null || val === '') {
      if (def.default !== undefined) val = def.default;
      else continue;
    }
    if (def.type === 'integer' || def.type === 'number') {
      if (typeof val === 'string' && /^-?\d+(\.\d+)?$/.test(val.trim())) val = Number(val);
      if (typeof val !== 'number' || !Number.isFinite(val)) {
        errors.push(`Argument "${key}" must be a number`);
        continue;
      }
      if (def.type === 'integer' && !Number.isInteger(val)) {
        errors.push(`Argument "${key}" must be an integer`);
        continue;
      }
      if (def.minimum !== undefined && val < def.minimum) {
        errors.push(`Argument "${key}" must be >= ${def.minimum}`);
        continue;
      }
      if (def.maximum !== undefined && val > def.maximum) {
        errors.push(`Argument "${key}" must be <= ${def.maximum}`);
        continue;
      }
      out[key] = val;
    } else if (def.type === 'string') {
      if (typeof val !== 'string') {
        errors.push(`Argument "${key}" must be a string`);
        continue;
      }
      val = val.trim();
      if (def.minLength !== undefined && val.length < def.minLength) {
        errors.push(`Argument "${key}" must be at least ${def.minLength} characters`);
        continue;
      }
      if (def.maxLength !== undefined && val.length > def.maxLength) {
        errors.push(`Argument "${key}" is too long`);
        continue;
      }
      if (def.enum && !def.enum.includes(val)) {
        errors.push(`Argument "${key}" must be one of: ${def.enum.join(', ')}`);
        continue;
      }
      if (def.pattern && !(new RegExp(def.pattern).test(val))) {
        errors.push(`Argument "${key}" has invalid format`);
        continue;
      }
      out[key] = val;
    } else if (def.type === 'boolean') {
      out[key] = Boolean(val);
    } else if (def.type === 'array') {
      if (!Array.isArray(val)) {
        errors.push(`Argument "${key}" must be an array`);
        continue;
      }
      out[key] = val;
    }
  }

  if (schema.oneOfRequired) {
    const present = schema.oneOfRequired.filter((k) => out[k] !== undefined && out[k] !== '');
    if (present.length !== 1) errors.push(`Exactly one of ${schema.oneOfRequired.join(', ')} is required`);
  }

  return { ok: errors.length === 0, args: out, errors };
}

function stableKey(value) {
  if (Array.isArray(value)) return `[${value.map(stableKey).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${stableKey(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function cacheGet(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function cacheSet(key, value, ttlMs) {
  if (ttlMs <= 0) return;
  if (cache.size >= CACHE_MAX) {
    const first = cache.keys().next().value;
    cache.delete(first);
  }
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function clearCache() {
  cache.clear();
}

// ------------------------------------------------------------------ execution
async function runTool(name, rawArgs, ctx) {
  const tool = tools.get(name);
  if (!tool) {
    return { ok: false, tool: name, error: { code: 'UNKNOWN_TOOL', message: `Unknown tool "${name}"` } };
  }
  if (!roleAllowed(tool, ctx.role)) {
    return {
      ok: false,
      tool: name,
      error: { code: 'FORBIDDEN', message: `Your role (${ctx.role}) is not allowed to use the ${name} tool.` },
    };
  }
  const validation = validateArgs(tool.parameters, rawArgs);
  if (!validation.ok) {
    return { ok: false, tool: name, error: { code: 'INVALID_ARGS', message: validation.errors.join('; ') } };
  }
  const args = validation.args;

  const cfg = getAiConfig(ctx.plan);
  const cacheKey = `${ctx.tenantId}|${name}|${stableKey(args)}`;
  if (tool.cache !== false) {
    const hit = cacheGet(cacheKey);
    if (hit) return { ...hit, cached: true };
  }

  try {
    const payload = await tool.handler(ctx, args);
    const envelope = {
      ok: true,
      tool: name,
      currency: ctx.currency,
      timezone: ctx.timezone,
      as_of: ctx.asOf,
      ...(args.period ? { period: { key: args.period, label: (require('../periods').periodLabel(args.period)) } } : {}),
      ...payload,
    };
    if (tool.cache !== false) cacheSet(cacheKey, envelope, cfg.toolCacheTtlMs);
    return envelope;
  } catch (err) {
    if (err && err.aiData === true) {
      return { ok: false, tool: name, error: { code: err.code || 'ERROR', message: err.message } };
    }
    if (err && ['NOT_FOUND', 'AMBIGUOUS', 'VALIDATION_ERROR'].includes(err.code)) {
      return { ok: false, tool: name, error: { code: err.code, message: err.message } };
    }
    console.error(`[AI tool:${name}] execution failed:`, err?.message || err);
    return {
      ok: false,
      tool: name,
      error: { code: 'EXECUTION_ERROR', message: 'The tool could not complete this request.' },
    };
  }
}

function summarize(name, args, result) {
  const tool = tools.get(name);
  try {
    if (tool?.summarize) return tool.summarize(args || {}, result || {});
  } catch {
    // ignore summary errors
  }
  return name.replace(/_/g, ' ');
}

module.exports = {
  register,
  getTool,
  listForRole,
  toProviderTools,
  validateArgs,
  runTool,
  summarize,
  clearCache,
  roleAllowed,
};
