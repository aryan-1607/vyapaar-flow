// Backfill / reindex the RAG knowledge base (help articles + tenant product/customer text).
// Usage:
//   npm run rag:backfill                 # reindex everything (embeds changed docs only unless model changed)
//   npm run rag:backfill -- --diff-only  # only embed documents whose content hash changed
//   npm run rag:backfill -- --tenant=<uuid>
require('dotenv').config();
const { pool } = require('../src/config/db');
const { indexer, embeddings } = require('../src/modules/ai/rag');

(async () => {
  const args = process.argv.slice(2);
  const tenantArg = args.find((a) => a.startsWith('--tenant='));
  const tenantId = tenantArg ? tenantArg.slice('--tenant='.length).trim() || null : null;
  const diffOnly = args.includes('--diff-only');

  const embCfg = embeddings.getEmbeddingConfig();
  console.log(
    `[rag:backfill] embedding model=${embeddings.getEmbeddingModelName()} providerEmbeddings=${embCfg.providerUsable} diffOnly=${diffOnly}${tenantId ? ` tenant=${tenantId}` : ''}`
  );

  const stats = await indexer.reindexAll({ force: !diffOnly, tenantId });
  console.log('[rag:backfill] completed:', JSON.stringify(stats));
})().catch((err) => {
  console.error('[rag:backfill] failed:', err?.message || err);
  process.exitCode = 1;
}).finally(async () => {
  await pool.end().catch(() => {});
});
