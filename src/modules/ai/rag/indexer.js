// Knowledge indexer: content-hash diffed indexing of global help articles plus
// tenant-scoped product/customer text (names, SKUs, descriptions, notes).
// Never indexes structured numbers — those always come from deterministic analytics tools.
const { query } = require('../../../config/db');
const { HELP_ARTICLES } = require('./helpArticles');
const { chunkText, contentHash, tokenize } = require('./text');
const embeddings = require('./embeddings');

const DEFAULT_SYNC_TTL_MS = 60000;
const lastTenantSync = new Map();
const pending = new Map();
let globalSynced = false;
let vectorColumnSupport = null;

function syncTtlMs() {
  const n = Number(process.env.AI_RAG_SYNC_TTL_MS);
  return Number.isFinite(n) && n >= 0 ? n : DEFAULT_SYNC_TTL_MS;
}

function singleFlight(key, fn) {
  const existing = pending.get(key);
  if (existing) return existing;
  const next = Promise.resolve()
    .then(fn)
    .finally(() => pending.delete(key));
  pending.set(key, next);
  return next;
}

async function hasVectorColumn() {
  if (vectorColumnSupport !== null) return vectorColumnSupport;
  const { rows } = await query(
    `SELECT 1
       FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'ai_knowledge_chunks' AND column_name = 'embedding_vec'`
  );
  vectorColumnSupport = rows.length > 0;
  return vectorColumnSupport;
}

async function findDocument(tenantId, sourceType, sourceId) {
  const { rows } = tenantId
    ? await query(
        `SELECT id, content_hash FROM ai_knowledge_documents
          WHERE tenant_id = $1 AND source_type = $2 AND source_id = $3`,
        [tenantId, sourceType, sourceId]
      )
    : await query(
        `SELECT id, content_hash FROM ai_knowledge_documents
          WHERE tenant_id IS NULL AND source_type = $1 AND source_id = $2`,
        [sourceType, sourceId]
      );
  return rows[0] || null;
}

// Upsert one document. Re-embeds only when title/body hash or embedding model changed
// (or when forced), so unchanged content costs zero embedding calls.
async function upsertDocument({ tenantId = null, sourceType, sourceId, title, body, metadata = {}, modelName, force = false }) {
  const hash = contentHash(sourceType, sourceId, title, body);
  const existing = await findDocument(tenantId, sourceType, sourceId);
  let documentId = existing?.id || null;
  let changed = false;

  if (!existing) {
    const { rows } = await query(
      `INSERT INTO ai_knowledge_documents (tenant_id, source_type, source_id, title, body, content_hash, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
       RETURNING id`,
      [tenantId, sourceType, sourceId, title, body, hash, JSON.stringify(metadata || {})]
    );
    documentId = rows[0].id;
    changed = true;
  } else {
    const chunkRes = await query(
      `SELECT embedding_model FROM ai_knowledge_chunks WHERE document_id = $1`,
      [documentId]
    );
    const chunksFresh =
      chunkRes.rowCount > 0 && chunkRes.rows.every((r) => r.embedding_model === modelName);
    if (force || existing.content_hash !== hash || !chunksFresh) {
      await query(
        `UPDATE ai_knowledge_documents
            SET title = $1, body = $2, content_hash = $3, metadata = $4::jsonb, updated_at = now()
          WHERE id = $5`,
        [title, body, hash, JSON.stringify(metadata || {}), documentId]
      );
      changed = true;
    }
  }

  if (!changed) return { changed: false, documentId, chunks: 0 };

  const chunks = chunkText(body);
  if (!chunks.length) {
    await query('DELETE FROM ai_knowledge_chunks WHERE document_id = $1', [documentId]);
    return { changed: true, documentId, chunks: 0 };
  }

  // Embed title-prefixed chunks so title words carry vector weight.
  const { model, vectors } = await embeddings.embedTexts(chunks.map((c) => `${title}\n${c}`));
  const useVecColumn = await hasVectorColumn();

  await query('DELETE FROM ai_knowledge_chunks WHERE document_id = $1', [documentId]);
  for (let i = 0; i < chunks.length; i += 1) {
    const content = chunks[i];
    const vec = vectors[i];
    const { rows } = await query(
      `INSERT INTO ai_knowledge_chunks
         (document_id, tenant_id, chunk_index, content, content_hash, token_count, embedding, embedding_model, embedding_dim)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9)
       RETURNING id`,
      [
        documentId,
        tenantId,
        i,
        content,
        contentHash(content),
        tokenize(content).length,
        JSON.stringify(vec),
        model,
        vec.length,
      ]
    );
    if (useVecColumn) {
      await query(
        'UPDATE ai_knowledge_chunks SET embedding_vec = $1::vector WHERE id = $2',
        [embeddings.toVectorLiteral(vec), rows[0].id]
      );
    }
  }
  return { changed: true, documentId, chunks: chunks.length };
}

// Global help articles (tenant_id NULL). Called once per process unless forced.
async function syncGlobalHelp({ force = false } = {}) {
  return singleFlight('global', async () => {
    const modelName = embeddings.getEmbeddingModelName();
    let changed = 0;
    let chunks = 0;
    for (const a of HELP_ARTICLES) {
      const res = await upsertDocument({
        tenantId: null,
        sourceType: 'help',
        sourceId: a.slug,
        title: a.title,
        body: a.body,
        metadata: { slug: a.slug },
        modelName,
        force,
      });
      if (res.changed) {
        changed += 1;
        chunks += res.chunks;
      }
    }
    await query(
      `DELETE FROM ai_knowledge_documents
        WHERE tenant_id IS NULL AND source_type = 'help' AND NOT (source_id = ANY($1::text[]))`,
      [HELP_ARTICLES.map((a) => a.slug)]
    );
    globalSynced = true;
    return { documents: HELP_ARTICLES.length, changed, chunks };
  });
}

// Index the tenant's product descriptions and customer notes. Diffs by content hash and
// prunes documents whose source row was deleted.
async function syncTenant(tenantId, { force = false } = {}) {
  return singleFlight(`tenant:${tenantId}`, async () => {
    const modelName = embeddings.getEmbeddingModelName();
    const [prodRes, custRes] = await Promise.all([
      query(
        `SELECT id, name, sku, description, unit, status
           FROM products
          WHERE tenant_id = $1 AND status = 'active'`,
        [tenantId]
      ),
      query(
        `SELECT id, name, notes
           FROM customers
          WHERE tenant_id = $1`,
        [tenantId]
      ),
    ]);

    let changed = 0;
    let chunks = 0;
    const productIds = [];
    for (const p of prodRes.rows) {
      productIds.push(String(p.id));
      const res = await upsertDocument({
        tenantId,
        sourceType: 'product',
        sourceId: String(p.id),
        title: `${p.name} (${p.sku})`,
        body: `${p.name} (${p.sku}). ${p.description || 'No description.'}`,
        metadata: { sku: p.sku, status: p.status },
        modelName,
        force,
      });
      if (res.changed) {
        changed += 1;
        chunks += res.chunks;
      }
    }

    const customerIds = [];
    for (const c of custRes.rows) {
      customerIds.push(String(c.id));
      const res = await upsertDocument({
        tenantId,
        sourceType: 'customer',
        sourceId: String(c.id),
        title: c.name,
        body: `${c.name}. ${c.notes || 'No notes.'}`,
        metadata: {},
        modelName,
        force,
      });
      if (res.changed) {
        changed += 1;
        chunks += res.chunks;
      }
    }

    // Prune removed products/customers (delete cleanup).
    await query(
      `DELETE FROM ai_knowledge_documents
        WHERE tenant_id = $1 AND source_type = 'product' AND NOT (source_id = ANY($2::text[]))`,
      [tenantId, productIds]
    );
    await query(
      `DELETE FROM ai_knowledge_documents
        WHERE tenant_id = $1 AND source_type = 'customer' AND NOT (source_id = ANY($2::text[]))`,
      [tenantId, customerIds]
    );

    lastTenantSync.set(tenantId, Date.now());
    return {
      products: prodRes.rowCount,
      customers: custRes.rowCount,
      documents: prodRes.rowCount + custRes.rowCount,
      changed,
      chunks,
    };
  });
}

// Lazily make sure global + tenant knowledge is indexed before retrieval.
// Tenant resync is throttled by AI_RAG_SYNC_TTL_MS so content edits are picked up
// automatically (content-hash diff) without touching product/customer routes.
async function ensureIndexed(tenantId, { force = false } = {}) {
  if (!globalSynced || force) await syncGlobalHelp({ force });
  const last = lastTenantSync.get(tenantId) || 0;
  if (force || Date.now() - last >= syncTtlMs()) {
    await syncTenant(tenantId, { force });
  }
}

// Explicit cleanup helper for direct source deletion (also handled by DB triggers).
async function removeSource(tenantId, sourceType, sourceId) {
  await query(
    `DELETE FROM ai_knowledge_documents WHERE tenant_id = $1 AND source_type = $2 AND source_id = $3`,
    [tenantId, sourceType, String(sourceId)]
  );
}

// Backfill: index all help articles + every tenant in the database.
async function reindexAll({ force = true, tenantId = null } = {}) {
  const started = Date.now();
  const help = await syncGlobalHelp({ force });

  let tenantIds;
  if (tenantId) {
    tenantIds = [tenantId];
  } else {
    const { rows } = await query(
      `SELECT id FROM tenants
       UNION
       SELECT DISTINCT tenant_id AS id FROM ai_knowledge_documents WHERE tenant_id IS NOT NULL`
    );
    tenantIds = rows.map((r) => r.id);
  }

  let documents = 0;
  let changed = 0;
  let chunks = 0;
  for (const tid of tenantIds) {
    const res = await syncTenant(tid, { force });
    documents += res.documents;
    changed += res.changed;
    chunks += res.chunks;
  }
  return {
    help,
    tenants: tenantIds.length,
    documents: documents + (help?.documents || 0),
    changed: changed + (help?.changed || 0),
    chunks: chunks + (help?.chunks || 0),
    durationMs: Date.now() - started,
  };
}

// Test helper: reset process-level caches (does not touch the database).
function resetCaches() {
  lastTenantSync.clear();
  pending.clear();
  globalSynced = false;
  vectorColumnSupport = null;
}

module.exports = {
  syncGlobalHelp,
  syncTenant,
  ensureIndexed,
  upsertDocument,
  removeSource,
  reindexAll,
  resetCaches,
  syncTtlMs,
  hasVectorColumn,
};
