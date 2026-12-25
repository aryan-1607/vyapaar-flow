// Embeddings for RAG with two interchangeable backends:
// 1) Provider embeddings (OpenAI-compatible POST /embeddings) when configured via env.
// 2) Deterministic local hashed embedding (no network / no keys) used offline, in tests
//    and as an automatic fallback when the provider call fails.
const { getProviderConfig } = require('../config');
const { STOP_WORDS } = require('./text');

const LOCAL_DIM = 256;
const LOCAL_MODEL = `local-hash-v1:${LOCAL_DIM}`;
const PROVIDER_TIMEOUT_MS = 10000;
const PROVIDER_BATCH_SIZE = 64;

function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function addFeature(vec, feature, weight) {
  const h1 = fnv1a(feature);
  const h2 = fnv1a(`s|${feature}`);
  const idx = h1 % vec.length;
  const sign = h2 & 1 ? 1 : -1;
  vec[idx] += sign * weight;
}

function localVector(text) {
  const vec = new Array(LOCAL_DIM).fill(0);
  const words = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));

  for (const w of words) {
    addFeature(vec, `w:${w}`, 1.0);
    // Character trigrams give partial credit for morphological variants (reorder/reordering).
    const padded = `^${w}$`;
    for (let i = 0; i + 3 <= padded.length; i += 1) {
      addFeature(vec, `g:${padded.slice(i, i + 3)}`, 0.3);
    }
  }

  let norm = 0;
  for (const v of vec) norm += v * v;
  norm = Math.sqrt(norm);
  if (norm > 0) {
    for (let i = 0; i < vec.length; i += 1) vec[i] = Number((vec[i] / norm).toFixed(6));
  } else {
    return vec;
  }
  return vec;
}

function getEmbeddingConfig() {
  const mode = String(process.env.AI_EMBEDDING_PROVIDER || 'auto').trim().toLowerCase() || 'auto';
  const ai = getProviderConfig();
  const model = String(process.env.AI_EMBEDDING_MODEL || '').trim();
  const apiKey = String(process.env.AI_EMBEDDING_API_KEY || ai.apiKey || '').trim();
  const baseUrl = String(process.env.AI_EMBEDDING_BASE_URL || ai.baseUrl || '').trim();
  const compatibleProvider = !ai.provider || ['openai', 'provider', 'openai_compatible', 'azure'].includes(ai.provider);
  const providerUsable =
    mode !== 'local' && mode !== 'off' && Boolean(model && apiKey && baseUrl && compatibleProvider);
  return { mode, model, apiKey, baseUrl, providerUsable };
}

function getEmbeddingModelName() {
  const cfg = getEmbeddingConfig();
  return cfg.providerUsable ? `provider:${cfg.model}` : LOCAL_MODEL;
}

let lastProviderWarningAt = 0;
function warnProviderFailure(err) {
  const now = Date.now();
  if (now - lastProviderWarningAt > 60000) {
    lastProviderWarningAt = now;
    console.warn(`[AI RAG] embedding provider failed, using local embeddings: ${err?.message || err}`);
  }
}

async function providerEmbed(texts, cfg) {
  const url = `${cfg.baseUrl.replace(/\/+$/, '')}/embeddings`;
  const out = [];
  for (let i = 0; i < texts.length; i += PROVIDER_BATCH_SIZE) {
    const batch = texts.slice(i, i + PROVIDER_BATCH_SIZE);
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({ model: cfg.model, input: batch }),
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`embedding provider HTTP ${res.status}${body ? `: ${body.slice(0, 120)}` : ''}`);
    }
    const json = await res.json();
    const rows = Array.isArray(json?.data) ? [...json.data].sort((a, b) => (a.index ?? 0) - (b.index ?? 0)) : [];
    if (rows.length !== batch.length) throw new Error('embedding provider returned an unexpected row count');
    for (const row of rows) {
      const vec = Array.isArray(row?.embedding) ? row.embedding.map(Number) : null;
      if (!vec || !vec.length || vec.some((v) => !Number.isFinite(v))) {
        throw new Error('embedding provider returned an invalid vector');
      }
      out.push(vec);
    }
  }
  return out;
}

// Embed one or more texts. Returns { model, vectors } where vectors always match `texts` order.
async function embedTexts(texts) {
  const list = (Array.isArray(texts) ? texts : [texts]).map((t) => String(t ?? ''));
  const cfg = getEmbeddingConfig();
  if (cfg.providerUsable) {
    try {
      const vectors = await providerEmbed(list, cfg);
      return { model: `provider:${cfg.model}`, vectors };
    } catch (err) {
      warnProviderFailure(err);
    }
  }
  return { model: LOCAL_MODEL, vectors: list.map((t) => localVector(t)) };
}

async function embedText(text) {
  const { model, vectors } = await embedTexts([text]);
  return { model, vector: vectors[0] };
}

function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || !a.length || a.length !== b.length) return null;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    const x = Number(a[i] || 0);
    const y = Number(b[i] || 0);
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  if (na <= 0 || nb <= 0) return null;
  return dot / Math.sqrt(na * nb);
}

function toVectorLiteral(vec) {
  return `[${vec.map((v) => Number(v)).join(',')}]`;
}

module.exports = {
  LOCAL_DIM,
  LOCAL_MODEL,
  localVector,
  getEmbeddingConfig,
  getEmbeddingModelName,
  embedTexts,
  embedText,
  cosineSimilarity,
  toVectorLiteral,
};
