-- AI Assistant upgrade (Phase 1 + Phase 3): traces, message metadata, feedback

ALTER TABLE ai_messages ADD COLUMN IF NOT EXISTS mode TEXT;
ALTER TABLE ai_messages ADD COLUMN IF NOT EXISTS provider TEXT;
ALTER TABLE ai_messages ADD COLUMN IF NOT EXISTS model TEXT;
ALTER TABLE ai_messages ADD COLUMN IF NOT EXISTS latency_ms INTEGER;
ALTER TABLE ai_messages ADD COLUMN IF NOT EXISTS tokens_in INTEGER;
ALTER TABLE ai_messages ADD COLUMN IF NOT EXISTS tokens_out INTEGER;
ALTER TABLE ai_messages ADD COLUMN IF NOT EXISTS trace_id UUID;
ALTER TABLE ai_messages ADD COLUMN IF NOT EXISTS feedback TEXT CHECK (feedback IS NULL OR feedback IN ('up','down'));
ALTER TABLE ai_messages ADD COLUMN IF NOT EXISTS feedback_comment TEXT;
ALTER TABLE ai_messages ADD COLUMN IF NOT EXISTS feedback_at TIMESTAMPTZ;

-- One row per AI request (LLM agent, legacy fallback or security guard).
-- Trace stores tool names + arg previews + timings + token/latency/cost accounting, never raw customer PII dumps.
CREATE TABLE IF NOT EXISTS ai_traces (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id           UUID REFERENCES users(id) ON DELETE SET NULL,
  conversation_id   UUID REFERENCES ai_conversations(id) ON DELETE SET NULL,
  message_id        UUID REFERENCES ai_messages(id) ON DELETE SET NULL,
  mode              TEXT NOT NULL,
  provider          TEXT,
  model             TEXT,
  status            TEXT NOT NULL DEFAULT 'ok',
  error_code        TEXT,
  fallback_reason   TEXT,
  steps             JSONB NOT NULL DEFAULT '[]'::jsonb,
  tools_used        TEXT[] NOT NULL DEFAULT '{}',
  tokens_in         INTEGER NOT NULL DEFAULT 0,
  tokens_out        INTEGER NOT NULL DEFAULT 0,
  cost_usd          NUMERIC(12,6) NOT NULL DEFAULT 0,
  latency_ms        INTEGER NOT NULL DEFAULT 0,
  grounding         JSONB,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_traces_tenant_created_idx ON ai_traces (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ai_traces_user_created_idx ON ai_traces (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ai_traces_conv_idx ON ai_traces (conversation_id);
