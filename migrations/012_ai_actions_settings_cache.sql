-- Phase M5 (Safe Actions) + Tenant AI Settings (consent switch) + Response Cache

CREATE TABLE IF NOT EXISTS ai_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  conversation_id UUID REFERENCES ai_conversations(id) ON DELETE SET NULL,
  action_type TEXT NOT NULL CHECK (action_type IN ('draft_po', 'stock_adjustment', 'create_customer', 'record_payment', 'update_reorder_level')),
  params JSONB NOT NULL DEFAULT '{}'::jsonb,
  preview JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'confirmed', 'rejected', 'expired', 'failed')),
  idempotency_key TEXT,
  result_ref JSONB,
  error_message TEXT,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '30 minutes'),
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_actions_tenant_created ON ai_actions (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_actions_tenant_status ON ai_actions (tenant_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_actions_idempotency ON ai_actions (tenant_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS tenant_ai_settings (
  tenant_id UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  ai_enabled BOOLEAN NOT NULL DEFAULT true,
  digest_enabled BOOLEAN NOT NULL DEFAULT false,
  pseudonymize BOOLEAN NOT NULL DEFAULT true,
  monthly_quota INTEGER,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tenant_ai_settings_tenant_created ON tenant_ai_settings (tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ai_cache (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  cache_key TEXT NOT NULL,
  data_version TEXT NOT NULL DEFAULT 'v1',
  response JSONB NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_cache_tenant_key ON ai_cache (tenant_id, cache_key, data_version);
CREATE INDEX IF NOT EXISTS idx_ai_cache_tenant_created ON ai_cache (tenant_id, created_at DESC);
