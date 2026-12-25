-- Phase 4: Hybrid RAG knowledge index.
-- Storage-agnostic: embeddings live in JSONB (works without any extension); when the
-- pgvector extension is available we also keep a native vector column in sync and
-- use `<=>` for cosine similarity. Tenant filter is always applied in SQL retrieval.

CREATE TABLE IF NOT EXISTS ai_knowledge_documents (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID REFERENCES tenants(id) ON DELETE CASCADE,
  source_type   TEXT NOT NULL CHECK (source_type IN ('help', 'product', 'customer')),
  source_id     TEXT NOT NULL,
  title         TEXT NOT NULL,
  body          TEXT NOT NULL,
  content_hash  TEXT NOT NULL,
  metadata      JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Global help articles have tenant_id NULL; workspace documents are scoped per tenant.
CREATE UNIQUE INDEX IF NOT EXISTS ai_knowledge_docs_global_uq
  ON ai_knowledge_documents (source_type, source_id) WHERE tenant_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ai_knowledge_docs_tenant_uq
  ON ai_knowledge_documents (tenant_id, source_type, source_id) WHERE tenant_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ai_knowledge_docs_tenant_idx
  ON ai_knowledge_documents (tenant_id, source_type);

CREATE TABLE IF NOT EXISTS ai_knowledge_chunks (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id     UUID NOT NULL REFERENCES ai_knowledge_documents(id) ON DELETE CASCADE,
  tenant_id       UUID REFERENCES tenants(id) ON DELETE CASCADE,
  chunk_index     INTEGER NOT NULL DEFAULT 0,
  content         TEXT NOT NULL,
  content_hash    TEXT NOT NULL,
  token_count     INTEGER NOT NULL DEFAULT 0,
  embedding       JSONB,
  embedding_model TEXT,
  embedding_dim   INTEGER,
  tsv             tsvector GENERATED ALWAYS AS (to_tsvector('simple', coalesce(content, ''))) STORED,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (document_id, chunk_index)
);
CREATE INDEX IF NOT EXISTS ai_knowledge_chunks_doc_idx ON ai_knowledge_chunks (document_id);
CREATE INDEX IF NOT EXISTS ai_knowledge_chunks_tenant_idx ON ai_knowledge_chunks (tenant_id);
CREATE INDEX IF NOT EXISTS ai_knowledge_chunks_tsv_idx ON ai_knowledge_chunks USING GIN (tsv);

-- Optional native vector column (only when pgvector is installed on the server).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'vector') THEN
    CREATE EXTENSION IF NOT EXISTS vector;
    EXECUTE 'ALTER TABLE ai_knowledge_chunks ADD COLUMN IF NOT EXISTS embedding_vec vector';
  END IF;
END $$;

-- Delete cleanup: removing a product or customer immediately removes its indexed knowledge.
CREATE OR REPLACE FUNCTION ai_knowledge_cleanup_source() RETURNS trigger AS $$
BEGIN
  DELETE FROM ai_knowledge_documents
   WHERE tenant_id = OLD.tenant_id
     AND source_type = TG_ARGV[0]
     AND source_id = OLD.id::text;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS ai_knowledge_products_cleanup ON products;
CREATE TRIGGER ai_knowledge_products_cleanup
  AFTER DELETE ON products
  FOR EACH ROW EXECUTE FUNCTION ai_knowledge_cleanup_source('product');

DROP TRIGGER IF EXISTS ai_knowledge_customers_cleanup ON customers;
CREATE TRIGGER ai_knowledge_customers_cleanup
  AFTER DELETE ON customers
  FOR EACH ROW EXECUTE FUNCTION ai_knowledge_cleanup_source('customer');

-- Products are soft-deleted (status = 'archived'); archive removes its indexed text too.
CREATE OR REPLACE FUNCTION ai_knowledge_cleanup_archived_product() RETURNS trigger AS $$
BEGIN
  IF NEW.status = 'archived' AND OLD.status IS DISTINCT FROM 'archived' THEN
    DELETE FROM ai_knowledge_documents
     WHERE tenant_id = NEW.tenant_id AND source_type = 'product' AND source_id = NEW.id::text;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS ai_knowledge_products_archive_cleanup ON products;
CREATE TRIGGER ai_knowledge_products_archive_cleanup
  AFTER UPDATE OF status ON products
  FOR EACH ROW EXECUTE FUNCTION ai_knowledge_cleanup_archived_product();
