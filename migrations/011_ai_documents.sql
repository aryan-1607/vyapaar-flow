-- Phase 6: AI document / vision extraction with human review + audit.
-- Uploaded files are NOT stored; only the structured draft and review outcome are kept.

CREATE TABLE IF NOT EXISTS ai_documents (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id          UUID REFERENCES users(id) ON DELETE SET NULL,
  filename         TEXT NOT NULL,
  mime_type        TEXT NOT NULL,
  size_bytes       INTEGER NOT NULL DEFAULT 0,
  source           TEXT NOT NULL DEFAULT 'text' CHECK (source IN ('vision', 'text', 'manual')),
  status           TEXT NOT NULL DEFAULT 'extracted' CHECK (status IN ('extracted', 'confirmed', 'discarded', 'failed')),
  doc_type         TEXT,
  model            TEXT,
  confidence       DOUBLE PRECISION,
  extracted        JSONB NOT NULL DEFAULT '{}'::jsonb,
  reviewed         JSONB,
  review_result    JSONB,
  linked_order_id  UUID REFERENCES orders(id) ON DELETE SET NULL,
  error_message    TEXT,
  reviewed_by      UUID REFERENCES users(id) ON DELETE SET NULL,
  confirmed_at     TIMESTAMPTZ,
  discarded_at     TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_documents_tenant_user_idx ON ai_documents (tenant_id, user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ai_documents_status_idx ON ai_documents (tenant_id, status);

-- Accepted / rejected record of AI-proposed actions (reviewed confirmations and discards).
CREATE TABLE IF NOT EXISTS ai_action_audit (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id      UUID REFERENCES users(id) ON DELETE SET NULL,
  action       TEXT NOT NULL,
  entity_type  TEXT,
  entity_id    UUID,
  accepted     BOOLEAN NOT NULL,
  detail       JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_action_audit_tenant_idx ON ai_action_audit (tenant_id, created_at DESC);
