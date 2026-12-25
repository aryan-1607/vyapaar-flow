// Hybrid retrieval: lexical scoring + Postgres full-text rank + embedding cosine
// similarity fused with Reciprocal Rank Fusion (RRF).
//
// Tenant isolation: the SQL query always filters `d.tenant_id = $1 OR d.tenant_id IS NULL`
// (global help articles are NULL; workspace docs belong to exactly one tenant), so another
// tenant's indexed text can never be retrieved even if ranking were wrong.
const { query } = require('../../../config/db');
const indexer = require('./indexer');
const embeddings = require('./embeddings');
const { tokenize, scoreText, snippet } = require('./text');

const RRF_K = 60;
const W_LEXICAL = 1.0;
const W_FTS = 0.7;
const W_VECTOR = 0.9;
const CANDIDATE_LIMIT = 2000;

function numEnv(name, def) {
  const n = Number(process.env[name]);
  return Number.isFinite(n) ? n : def;
}

function vectorOnlyThreshold() {
  return Math.min(0.99, Math.max(0, numEnv('AI_RAG_VECTOR_ONLY_SIMILARITY', 0.72)));
}

function isCapabilityQuery(q) {
  return /what can (you|the ai|this (assistant|tool))|what do you do|your (features|capabilities)|kya kar sakte|capabilities/i.test(
    String(q || '')
  );
}

function parseEmbedding(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

async function fetchCandidates({ tenantId, tokens, sourceTypes, useVector, qVector }) {
  const params = [tenantId];
  let where = '(d.tenant_id = $1 OR d.tenant_id IS NULL)';
  if (Array.isArray(sourceTypes) && sourceTypes.length) {
    params.push(sourceTypes);
    where += ` AND d.source_type = ANY($${params.length}::text[])`;
  }

  let ftsExpr = '0::float8';
  if (tokens.length) {
    params.push(tokens.join(' OR '));
    ftsExpr = `ts_rank_cd(c.tsv, websearch_to_tsquery('simple', $${params.length}))`;
  }

  let vecExpr = 'NULL::float8';
  if (useVector && qVector) {
    params.push(embeddings.toVectorLiteral(qVector));
    vecExpr = `CASE WHEN c.embedding_vec IS NULL THEN NULL ELSE 1 - (c.embedding_vec <=> $${params.length}::vector) END`;
  }

  params.push(CANDIDATE_LIMIT);
  const sql = `
    SELECT c.id AS chunk_id, c.document_id, c.content, c.embedding, c.embedding_model, c.embedding_dim,
           d.tenant_id, d.source_type, d.source_id, d.title,
           ${ftsExpr} AS fts_rank,
           ${vecExpr} AS vec_sim
      FROM ai_knowledge_chunks c
      JOIN ai_knowledge_documents d ON d.id = c.document_id
     WHERE ${where}
     ORDER BY d.source_type, d.source_id, c.chunk_index
     LIMIT $${params.length}`;
  const { rows } = await query(sql, params);
  return rows;
}

async function retrieve({ tenantId, query: rawQuery, limit = 5, sourceTypes = null, ensure = true, forceSync = false } = {}) {
  const q = String(rawQuery || '').trim();
  const topK = Math.min(8, Math.max(1, Math.trunc(Number(limit) || 5)));
  if (!q) return { results: [], total: 0, truncated: false, backend: 'none', vector: false, embedding_model: null };

  if (ensure) await indexer.ensureIndexed(tenantId, { force: forceSync });

  const tokens = tokenize(q, 8);
  const capability = isCapabilityQuery(q);
  const useVector = await indexer.hasVectorColumn();
  let qVector = null;
  let qModel = null;
  if (tokens.length || useVector) {
    try {
      const emb = await embeddings.embedText(q);
      qVector = emb.vector;
      qModel = emb.model;
    } catch {
      qVector = null;
      qModel = null;
    }
  }

  const rows = await fetchCandidates({ tenantId, tokens, sourceTypes, useVector, qVector });
  const vecOnly = vectorOnlyThreshold();

  const candidates = [];
  for (const row of rows) {
    let lexical = tokens.length ? scoreText(tokens, row.title, row.content) : 0;
    if (capability && row.source_type === 'help' && row.source_id === 'ai-assistant') lexical += 20;

    const fts = Number(row.fts_rank) || 0;

    let vec = null;
    if (qVector && row.embedding_model && row.embedding_model === qModel) {
      if (useVector && row.vec_sim !== null && row.vec_sim !== undefined) {
        vec = Number(row.vec_sim);
      } else {
        const stored = parseEmbedding(row.embedding);
        if (stored && stored.length === qVector.length) {
          vec = embeddings.cosineSimilarity(qVector, stored);
        }
      }
      if (vec !== null && !Number.isFinite(vec)) vec = null;
    }

    // Relevance gate: whole-word lexical matches (>=2 points) or a strong semantic
    // vector match (mainly for provider embeddings). Weak single-token coincidences
    // are rejected so "could not find" remains honest.
    const accepted = lexical >= 2 || (vec !== null && vec >= vecOnly) || (capability && row.source_id === 'ai-assistant');
    if (!accepted) continue;

    candidates.push({
      chunk_id: row.chunk_id,
      document_id: row.document_id,
      source_type: row.source_type,
      source_id: row.source_id,
      title: row.title,
      content: row.content,
      lexical,
      fts,
      vec,
    });
  }

  // Ranked lists for Reciprocal Rank Fusion.
  const byLexical = [...candidates].filter((c) => c.lexical > 0).sort((a, b) => b.lexical - a.lexical || a.title.localeCompare(b.title));
  const byFts = [...candidates].filter((c) => c.fts > 0).sort((a, b) => b.fts - a.fts || a.title.localeCompare(b.title));
  const byVec = [...candidates].filter((c) => c.vec !== null).sort((a, b) => b.vec - a.vec || a.title.localeCompare(b.title));

  const ranks = new Map(); // chunk_id -> { lex, fts, vec }
  const setRank = (list, key) => {
    list.forEach((c, i) => {
      if (!ranks.has(c.chunk_id)) ranks.set(c.chunk_id, {});
      ranks.get(c.chunk_id)[key] = i + 1;
    });
  };
  setRank(byLexical, 'lex');
  setRank(byFts, 'fts');
  setRank(byVec, 'vec');

  const fused = candidates.map((c) => {
    const r = ranks.get(c.chunk_id) || {};
    let rrf = 0;
    if (r.lex) rrf += W_LEXICAL / (RRF_K + r.lex);
    if (r.fts) rrf += W_FTS / (RRF_K + r.fts);
    if (r.vec) rrf += W_VECTOR / (RRF_K + r.vec);
    return { ...c, rrf };
  });

  // One result per document (best chunk).
  const bestByDoc = new Map();
  for (const c of fused) {
    const prev = bestByDoc.get(c.document_id);
    if (!prev || c.rrf > prev.rrf || (c.rrf === prev.rrf && c.lexical > prev.lexical)) {
      bestByDoc.set(c.document_id, c);
    }
  }

  const ranked = [...bestByDoc.values()].sort(
    (a, b) => b.rrf - a.rrf || b.lexical - a.lexical || b.fts - a.fts || a.title.localeCompare(b.title)
  );

  const results = ranked.slice(0, topK).map((c) => ({
    source_type: c.source_type,
    id: c.source_id,
    title: c.title,
    snippet: snippet(c.content),
    score: Number(c.rrf.toFixed(6)),
    lexical: c.lexical,
    similarity: c.vec === null ? null : Number(c.vec.toFixed(4)),
  }));

  return {
    results,
    total: ranked.length,
    truncated: ranked.length > results.length,
    backend: useVector ? 'pgvector+fts+jsonb' : 'fts+jsonb',
    vector: useVector,
    embedding_model: qModel,
  };
}

module.exports = { retrieve, isCapabilityQuery, RRF_K };
