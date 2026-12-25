// Lightweight numeric grounding check: every number in the final answer should be traceable
// to a tool result (or the user's own question / calendar context). Reports stats in meta.grounding.

function toNumber(token) {
  const cleaned = String(token).replace(/,/g, '');
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function extractNumbers(text) {
  const out = [];
  const re = /-?\d[\d,]*(?:\.\d+)?/g;
  let m;
  while ((m = re.exec(String(text || ''))) !== null) {
    const n = toNumber(m[0]);
    if (n !== null) out.push(n);
  }
  return out;
}

function collectFromUnknown(value, set) {
  if (value === null || value === undefined) return;
  if (typeof value === 'number') {
    if (Number.isFinite(value)) set.push(value);
    return;
  }
  if (typeof value === 'string') {
    for (const n of extractNumbers(value)) set.push(n);
    return;
  }
  if (Array.isArray(value)) {
    for (const v of value) collectFromUnknown(v, set);
    return;
  }
  if (typeof value === 'object') {
    for (const v of Object.values(value)) collectFromUnknown(v, set);
  }
}

function matchesAllowed(n, allowed) {
  const absN = Math.abs(n);
  const tol = Math.max(0.011, absN * 0.0005);
  for (const a of allowed) {
    if (Math.abs(Math.abs(a) - absN) <= tol) return true;
    if (Math.abs(a - n) <= tol) return true;
  }
  return false;
}

// toolResults: [{ name, args, result }], userMessage: string, ctx: { asOf, timezone, currency }
function checkGrounding(answer, toolResults, userMessage, ctx = {}) {
  const allowed = [];
  for (const tr of toolResults || []) {
    collectFromUnknown(tr.result, allowed);
    collectFromUnknown(tr.args, []); // args are user-derived; covered by userMessage but harmless
  }
  // Numbers present in the user's question / period labels / current date are legitimate context.
  collectFromUnknown(userMessage, allowed);
  for (const tr of toolResults || []) {
    if (tr.result?.period?.key) collectFromUnknown(tr.result.period.key, allowed);
  }
  if (ctx.asOf) {
    const d = new Date(ctx.asOf);
    if (!Number.isNaN(d.getTime())) {
      allowed.push(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    }
  }
  // Common small counts used in prose ("top 3", "2 products") are only allowed when they appear in data.
  const answerNumbers = extractNumbers(answer);
  const ungrounded = [];
  for (const n of answerNumbers) {
    if (!matchesAllowed(n, allowed)) ungrounded.push(n);
  }
  const checked = answerNumbers.length;
  return {
    checked,
    ungrounded: ungrounded.length,
    ungrounded_values: [...new Set(ungrounded)].slice(0, 6),
    ratio: checked === 0 ? 0 : Number(((checked - ungrounded.length) / checked).toFixed(4)),
  };
}

module.exports = { checkGrounding, extractNumbers };
