-- Day 2: per-tenant order number counter + order status history
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS order_seq INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS order_status_history (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  order_id     UUID NOT NULL,
  from_status  TEXT,
  to_status    TEXT NOT NULL,
  user_id      UUID REFERENCES users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (order_id, tenant_id) REFERENCES orders (id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS order_hist_idx ON order_status_history (tenant_id, order_id, created_at);
