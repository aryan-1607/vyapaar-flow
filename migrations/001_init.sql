-- Day 1 schema. Shared DB, shared tables, har table mein tenant_id.
CREATE TABLE IF NOT EXISTS tenants (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL,
  slug        TEXT NOT NULL UNIQUE,
  plan        TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free','pro','enterprise')),
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','deleted')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  email          TEXT NOT NULL,
  password_hash  TEXT NOT NULL,
  role           TEXT NOT NULL CHECK (role IN ('owner','admin','manager','staff','viewer')),
  is_active      BOOLEAN NOT NULL DEFAULT true,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Login sirf email+password se hota hai, isliye email globally unique (lowercase).
CREATE UNIQUE INDEX IF NOT EXISTS users_email_uq ON users (lower(email));
CREATE INDEX IF NOT EXISTS users_tenant_idx ON users (tenant_id);

CREATE TABLE IF NOT EXISTS products (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  sku            TEXT NOT NULL,
  name           TEXT NOT NULL,
  description    TEXT,
  unit           TEXT NOT NULL DEFAULT 'pcs',
  cost_price     NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (cost_price >= 0),
  sell_price     NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (sell_price >= 0),
  tax_pct        NUMERIC(5,2)  NOT NULL DEFAULT 0 CHECK (tax_pct >= 0),
  reorder_level  INTEGER NOT NULL DEFAULT 0 CHECK (reorder_level >= 0),
  on_hand        INTEGER NOT NULL DEFAULT 0 CHECK (on_hand >= 0),   -- negative stock DB level par block
  status         TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, sku),          -- SKU per tenant unique
  UNIQUE (id, tenant_id)            -- composite FK ke liye
);
CREATE INDEX IF NOT EXISTS products_tenant_created_idx ON products (tenant_id, created_at);
CREATE INDEX IF NOT EXISTS products_tenant_status_idx  ON products (tenant_id, status);

CREATE TABLE IF NOT EXISTS customers (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name             TEXT NOT NULL,
  email            TEXT,
  phone            TEXT,
  billing_address  TEXT,
  shipping_address TEXT,
  tax_id           TEXT,
  notes            TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id)
);
CREATE INDEX IF NOT EXISTS customers_tenant_idx ON customers (tenant_id, created_at);

CREATE TABLE IF NOT EXISTS orders (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  order_no        TEXT NOT NULL,
  customer_id     UUID,
  status          TEXT NOT NULL DEFAULT 'DRAFT'
                  CHECK (status IN ('DRAFT','CONFIRMED','PROCESSING','SHIPPED','DELIVERED','CANCELLED','RETURNED')),
  payment_status  TEXT NOT NULL DEFAULT 'UNPAID'
                  CHECK (payment_status IN ('UNPAID','PARTIAL','PAID','REFUNDED')),
  subtotal        NUMERIC(12,2) NOT NULL DEFAULT 0,
  discount        NUMERIC(12,2) NOT NULL DEFAULT 0,
  tax             NUMERIC(12,2) NOT NULL DEFAULT 0,
  total           NUMERIC(12,2) NOT NULL DEFAULT 0,
  created_by      UUID REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, order_no),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (customer_id, tenant_id) REFERENCES customers (id, tenant_id)
);
CREATE INDEX IF NOT EXISTS orders_tenant_created_idx ON orders (tenant_id, created_at);
CREATE INDEX IF NOT EXISTS orders_tenant_status_idx  ON orders (tenant_id, status);

CREATE TABLE IF NOT EXISTS order_items (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  order_id    UUID NOT NULL,
  product_id  UUID NOT NULL,
  qty         INTEGER NOT NULL CHECK (qty > 0),
  unit_price  NUMERIC(12,2) NOT NULL,   -- price snapshot
  tax_pct     NUMERIC(5,2)  NOT NULL DEFAULT 0,
  line_total  NUMERIC(12,2) NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (order_id,   tenant_id) REFERENCES orders   (id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (product_id, tenant_id) REFERENCES products (id, tenant_id)
);
CREATE INDEX IF NOT EXISTS order_items_order_idx ON order_items (tenant_id, order_id);

-- Immutable ledger: app code sirf INSERT karega, kabhi UPDATE/DELETE nahi.
CREATE TABLE IF NOT EXISTS stock_movements (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  product_id  UUID NOT NULL,
  type        TEXT NOT NULL CHECK (type IN
              ('PURCHASE_IN','SALE_OUT','ADJUSTMENT','RETURN_IN','RETURN_OUT','TRANSFER','DAMAGE')),
  quantity    INTEGER NOT NULL,
  before_qty  INTEGER NOT NULL,
  after_qty   INTEGER NOT NULL CHECK (after_qty >= 0),
  ref_type    TEXT,
  ref_id      UUID,
  user_id     UUID REFERENCES users(id),
  note        TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (product_id, tenant_id) REFERENCES products (id, tenant_id)
);
CREATE INDEX IF NOT EXISTS stock_mov_tenant_product_idx ON stock_movements (tenant_id, product_id, created_at);
