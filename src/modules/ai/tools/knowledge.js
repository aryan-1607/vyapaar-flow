// Knowledge search: hybrid RAG retrieval (lexical + Postgres full-text + embeddings via RRF)
// over global help articles and the tenant's product descriptions / customer notes.
// Falls back to in-memory keyword scoring if the RAG index is unavailable.
const { query } = require('../../../config/db');
const { likePattern } = require('../../../utils/like');
const rag = require('../rag');
const { HELP_ARTICLES } = require('../rag/helpArticles');
const { tokenize, scoreText, snippet } = require('../rag/text');

async function legacyKeywordSearch(tenantId, args) {
  const tokens = tokenize(args.query).slice(0, 8);
  const results = [];
  const isCapabilityQuery = /what can (you|the ai|this (assistant|tool))|what do you do|your (features|capabilities)|kya kar sakte|capabilities/i.test(
    args.query
  );

  for (const a of HELP_ARTICLES) {
    let score = scoreText(tokens, a.title, a.body);
    if (isCapabilityQuery && a.slug === 'ai-assistant') score += 20;
    // Relevance threshold: one incidental token hit (e.g. a brand word) is not a match.
    if (score >= 2) {
      results.push({
        source_type: 'help',
        id: a.slug,
        title: a.title,
        snippet: snippet(a.body),
        score,
      });
    }
  }

  if (tokens.length) {
    const patterns = tokens.slice(0, 4).map((t) => likePattern(t));
    const pIdx = patterns.map((_, i) => `$${i + 2}`);
    const likeAny = (cols) =>
      cols.map((c) => pIdx.map((p) => `COALESCE(${c}, '') ILIKE ${p} ESCAPE '\\'`).join(' OR ')).join(' OR ');

    const [prodRes, custRes] = await Promise.all([
      query(
        `SELECT id, name, sku, description
           FROM products
          WHERE tenant_id = $1 AND (${likeAny(['name', 'sku', 'description'])})
          LIMIT 10`,
        [tenantId, ...patterns]
      ),
      query(
        `SELECT id, name, notes
           FROM customers
          WHERE tenant_id = $1 AND (${likeAny(['name', 'notes'])})
          LIMIT 10`,
        [tenantId, ...patterns]
      ),
    ]);

    for (const p of prodRes.rows) {
      const body = `${p.name} (${p.sku}). ${p.description || 'No description.'}`;
      const score = scoreText(tokens, p.name, body);
      if (score >= 2) {
        results.push({ source_type: 'product', id: p.id, title: `${p.name} (${p.sku})`, snippet: snippet(body), score });
      }
    }
    for (const c of custRes.rows) {
      const body = `${c.name}. ${c.notes || 'No notes.'}`;
      const score = scoreText(tokens, c.name, body);
      if (score >= 2) {
        results.push({ source_type: 'customer', id: c.id, title: c.name, snippet: snippet(body), score });
      }
    }
  }

  results.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
  const limit = Math.min(8, Math.max(1, Number(args.limit) || 5));
  const top = results.slice(0, limit);
  return {
    query: args.query,
    retrieval: 'keyword',
    results: top,
    truncated: results.length > top.length,
    note: 'Use article/product/customer notes for explanations only; always use analytics tools for business numbers.',
  };
}

const searchKnowledge = {
  name: 'search_knowledge',
  title: 'Knowledge search',
  description:
    'Search VyaparFlow help articles plus product notes and customer notes in your workspace. Use for how-to questions, feature explanations and text lookups, never for numeric totals.',
  roles: ['owner', 'admin', 'manager'],
  parameters: {
    type: 'object',
    properties: {
      query: { type: 'string', minLength: 2, maxLength: 200 },
      limit: { type: 'integer', minimum: 1, maximum: 8, default: 5 },
    },
    required: ['query'],
    additionalProperties: false,
  },
  summarize: (args) => `Knowledge search · ${args.query}`,
  handler: async (ctx, args) => {
    try {
      const res = await rag.retrieve({
        tenantId: ctx.tenantId,
        query: args.query,
        limit: args.limit || 5,
        sourceTypes: ['help', 'product', 'customer'],
      });
      return {
        query: args.query,
        retrieval: 'hybrid',
        retrieval_backend: res.backend,
        embedding_model: res.embedding_model,
        results: res.results,
        truncated: res.truncated,
        note: 'Use article/product/customer notes for explanations only; always use analytics tools for business numbers.',
      };
    } catch (err) {
      console.warn('[AI knowledge] hybrid retrieval failed, using keyword fallback:', err?.message || err);
      return legacyKeywordSearch(ctx.tenantId, args);
    }
  },
};

module.exports = [searchKnowledge];
module.exports.HELP_ARTICLES = HELP_ARTICLES;
module.exports.legacyKeywordSearch = legacyKeywordSearch;
