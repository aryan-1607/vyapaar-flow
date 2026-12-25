// Deterministic inventory / stock / forecast tools (tenant-scoped, read-only).
const { query } = require('../../../config/db');
const { likePattern, splitTokens } = require('../../../utils/like');
const forecastService = require('../forecast');

const NON_CANCELLED = "o.status NOT IN ('CANCELLED','RETURNED')";
const n = (v) => Number(v || 0);
const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const iso = (d) => (d ? new Date(d).toISOString() : null);

function aiError(code, message) {
  const e = new Error(message);
  e.aiData = true;
  e.code = code;
  return e;
}

function mapProductRow(r) {
  return {
    id: r.id,
    name: r.name,
    sku: r.sku,
    unit: r.unit,
    onHand: n(r.on_hand),
    reorderLevel: n(r.reorder_level),
    sellPrice: round2(r.sell_price),
    costPrice: round2(r.cost_price),
    status: r.status,
    lowStock: r.status === 'active' && n(r.on_hand) <= n(r.reorder_level),
  };
}

async function searchProducts(tenantId, q, limit) {
  // Every word of the query must appear in the product name or SKU, so "a4 paper"
  // finds "A4 Copier Paper 75 GSM" while still ranking exact/prefix matches first.
  const tokens = splitTokens(q, 6);
  if (!tokens.length) return [];
  const params = [tenantId];
  const tokenConds = tokens.map((t) => {
    params.push(likePattern(t));
    const p = `$${params.length}`;
    return `(name ILIKE ${p} ESCAPE '\\' OR sku ILIKE ${p} ESCAPE '\\')`;
  });
  params.push(q);
  const exactP = `$${params.length}`;
  params.push(likePattern(`${q}%`));
  const prefixP = `$${params.length}`;
  params.push(likePattern(q));
  const phraseP = `$${params.length}`;
  params.push(limit);
  const limitP = `$${params.length}`;
  const { rows } = await query(
    `SELECT id, name, sku, unit, on_hand, reorder_level, sell_price::float8 AS sell_price,
            cost_price::float8 AS cost_price, status, description
       FROM products
      WHERE tenant_id = $1
        AND ${tokenConds.join(' AND ')}
      ORDER BY (lower(sku) = lower(${exactP})) DESC,
               (lower(name) = lower(${exactP})) DESC,
               (name ILIKE ${prefixP} ESCAPE '\\') DESC,
               (name ILIKE ${phraseP} ESCAPE '\\') DESC,
               (status = 'active') DESC,
               name ASC
      LIMIT ${limitP}`,
    params
  );
  return rows;
}

async function resolveProduct(tenantId, { productId, query: text }) {
  if (productId) {
    const { rows } = await query(
      `SELECT id, name, sku, unit, on_hand, reorder_level, sell_price::float8 AS sell_price,
              cost_price::float8 AS cost_price, tax_pct::float8 AS tax_pct, status, description
         FROM products WHERE id = $1 AND tenant_id = $2`,
      [productId, tenantId]
    );
    if (!rows[0]) throw aiError('NOT_FOUND', 'Product not found in your workspace.');
    return rows[0];
  }
  const rows = await searchProducts(tenantId, text, 4);
  if (!rows.length) throw aiError('NOT_FOUND', `No product matching "${text}" was found in your workspace.`);
  const exact = rows.find((r) => r.sku.toLowerCase() === text.toLowerCase() || r.name.toLowerCase() === text.toLowerCase());
  if (exact) return exact;
  const prefix = rows.filter((r) => r.name.toLowerCase().startsWith(text.toLowerCase()));
  if (prefix.length === 1) return prefix[0];
  if (rows.length === 1) return rows[0];
  if (prefix.length > 1) {
    // still ambiguous if more than one prefix match
    throw aiError('AMBIGUOUS', `Multiple products match "${text}": ${rows.slice(0, 4).map((r) => r.name).join(', ')}. Ask with a more specific name or SKU.`);
  }
  throw aiError('AMBIGUOUS', `Multiple products match "${text}": ${rows.slice(0, 4).map((r) => r.name).join(', ')}. Ask with a more specific name or SKU.`);
}

// ------------------------------------------------------------------ find_product
const findProduct = {
  name: 'find_product',
  title: 'Find product',
  description: 'Search products by name or SKU and return stock on hand, reorder level, prices and low-stock status.',
  roles: ['owner', 'admin', 'manager'],
  parameters: {
    type: 'object',
    properties: {
      query: { type: 'string', minLength: 1, maxLength: 100 },
      limit: { type: 'integer', minimum: 1, maximum: 10, default: 5 },
    },
    required: ['query'],
    additionalProperties: false,
  },
  summarize: (args) => `Find product · ${args.query}`,
  handler: async (ctx, args) => {
    const rows = await searchProducts(ctx.tenantId, args.query, args.limit + 1);
    const truncated = rows.length > args.limit;
    return {
      query: args.query,
      rows: rows.slice(0, args.limit).map(mapProductRow),
      truncated,
      note: truncated ? 'More matches exist; refine the query if needed.' : undefined,
    };
  },
};

// ------------------------------------------------------------------ product_details
const productDetails = {
  name: 'product_details',
  title: 'Product details',
  description: 'Get full details for one product (by exact name, SKU or productId): stock, prices, reorder level and last 30-day sales.',
  roles: ['owner', 'admin', 'manager'],
  parameters: {
    type: 'object',
    properties: {
      productId: { type: 'string', minLength: 36, maxLength: 36 },
      query: { type: 'string', minLength: 1, maxLength: 100 },
    },
    oneOfRequired: ['productId', 'query'],
    additionalProperties: false,
  },
  summarize: (args) => `Product details · ${args.query || 'product'}`,
  handler: async (ctx, args) => {
    const p = await resolveProduct(ctx.tenantId, { productId: args.productId, query: args.query });
    const [salesRes, lastRes] = await Promise.all([
      query(
        `SELECT COALESCE(sum(oi.qty), 0)::int AS units,
                COALESCE(sum(oi.line_total), 0)::float8 AS revenue
           FROM order_items oi
           JOIN orders o ON o.id = oi.order_id AND o.tenant_id = oi.tenant_id
          WHERE oi.tenant_id = $1 AND oi.product_id = $2 AND ${NON_CANCELLED}
            AND (o.created_at AT TIME ZONE $3) >= date_trunc('day', now() AT TIME ZONE $3) - interval '29 days'`,
        [ctx.tenantId, p.id, ctx.timezone]
      ),
      query(
        `SELECT max(o.created_at) AS last_sale_at
           FROM order_items oi
           JOIN orders o ON o.id = oi.order_id AND o.tenant_id = oi.tenant_id
          WHERE oi.tenant_id = $1 AND oi.product_id = $2 AND ${NON_CANCELLED}`,
        [ctx.tenantId, p.id]
      ),
    ]);
    const lastSaleAt = lastRes.rows[0]?.last_sale_at || null;
    const daysSince = lastSaleAt ? Math.max(0, Math.floor((Date.now() - new Date(lastSaleAt).getTime()) / 86400000)) : null;
    return {
      product: {
        id: p.id,
        name: p.name,
        sku: p.sku,
        description: p.description || null,
        unit: p.unit,
        onHand: n(p.on_hand),
        reorderLevel: n(p.reorder_level),
        costPrice: round2(p.cost_price),
        sellPrice: round2(p.sell_price),
        taxPct: round2(p.tax_pct),
        status: p.status,
        lowStock: p.status === 'active' && n(p.on_hand) <= n(p.reorder_level),
        stock_value_cost: round2(n(p.on_hand) * n(p.cost_price)),
      },
      sales_30d: {
        units: n(salesRes.rows[0]?.units),
        revenue: round2(salesRes.rows[0]?.revenue),
      },
      sales_window_days: 30,
      last_sale_at: iso(lastSaleAt),
      days_since_last_sale: daysSince,
    };
  },
};

// ------------------------------------------------------------------ stock_status
const stockStatus = {
  name: 'stock_status',
  title: 'Stock status',
  description: 'Get an overall inventory snapshot: active products, units on hand, stock value at cost/retail, low stock and out-of-stock counts.',
  roles: ['owner', 'admin', 'manager'],
  parameters: { type: 'object', properties: {}, additionalProperties: false },
  summarize: () => 'Stock status',
  handler: async (ctx) => {
    const { rows } = await query(
      `SELECT
         count(*) FILTER (WHERE status = 'active')::int AS active_products,
         count(*) FILTER (WHERE status = 'archived')::int AS archived_products,
         COALESCE(sum(on_hand) FILTER (WHERE status = 'active'), 0)::int AS units_on_hand,
         COALESCE(sum(on_hand * cost_price) FILTER (WHERE status = 'active'), 0)::float8 AS stock_value_cost,
         COALESCE(sum(on_hand * sell_price) FILTER (WHERE status = 'active'), 0)::float8 AS retail_value,
         count(*) FILTER (WHERE status = 'active' AND on_hand <= reorder_level)::int AS low_stock_count,
         count(*) FILTER (WHERE status = 'active' AND on_hand = 0)::int AS out_of_stock_count
       FROM products
      WHERE tenant_id = $1`,
      [ctx.tenantId]
    );
    const r = rows[0] || {};
    return {
      totals: {
        active_products: n(r.active_products),
        archived_products: n(r.archived_products),
        units_on_hand: n(r.units_on_hand),
        stock_value_cost: round2(r.stock_value_cost),
        retail_value: round2(r.retail_value),
        low_stock_count: n(r.low_stock_count),
        out_of_stock_count: n(r.out_of_stock_count),
      },
      note: 'Low stock means active products with on_hand <= reorder_level.',
    };
  },
};

// ------------------------------------------------------------------ low_stock
const lowStock = {
  name: 'low_stock',
  title: 'Low stock products',
  description: 'List active products that are at or below their reorder level (including out-of-stock items).',
  roles: ['owner', 'admin', 'manager'],
  parameters: {
    type: 'object',
    properties: { limit: { type: 'integer', minimum: 1, maximum: 25, default: 10 } },
    additionalProperties: false,
  },
  summarize: () => 'Low stock products',
  handler: async (ctx, args) => {
    const { rows } = await query(
      `SELECT name, sku, unit, on_hand, reorder_level,
              count(*) OVER ()::int AS total_low,
              count(*) FILTER (WHERE on_hand = 0) OVER ()::int AS total_out
         FROM products
        WHERE tenant_id = $1 AND status = 'active' AND on_hand <= reorder_level
        ORDER BY on_hand ASC, name ASC
        LIMIT $2`,
      [ctx.tenantId, args.limit + 1]
    );
    const truncated = rows.length > args.limit;
    return {
      total_low_stock: n(rows[0]?.total_low),
      out_of_stock: n(rows[0]?.total_out),
      rows: rows.slice(0, args.limit).map((r) => ({
        name: r.name,
        sku: r.sku,
        unit: r.unit,
        onHand: n(r.on_hand),
        reorderLevel: n(r.reorder_level),
        gap: Math.max(0, n(r.reorder_level) - n(r.on_hand)),
      })),
      truncated,
      note: 'Active products with on_hand <= reorder_level, lowest stock first.',
    };
  },
};

// ------------------------------------------------------------------ stock_movements
const MOVEMENT_TYPES = ['PURCHASE_IN', 'SALE_OUT', 'ADJUSTMENT', 'RETURN_IN', 'RETURN_OUT', 'TRANSFER', 'DAMAGE'];

const stockMovements = {
  name: 'stock_movements',
  title: 'Stock movements',
  description: 'Show recent stock ledger movements (purchase in, sale out, adjustments, damage, returns) optionally filtered by product name/SKU and movement type.',
  roles: ['owner', 'admin', 'manager'],
  parameters: {
    type: 'object',
    properties: {
      query: { type: 'string', minLength: 1, maxLength: 100 },
      days: { type: 'integer', minimum: 1, maximum: 365, default: 30 },
      type: { type: 'string', enum: MOVEMENT_TYPES },
      limit: { type: 'integer', minimum: 1, maximum: 30, default: 10 },
    },
    additionalProperties: false,
  },
  summarize: (args) => (args.query ? `Stock movements · ${args.query}` : 'Recent stock movements'),
  handler: async (ctx, args) => {
    const params = [ctx.tenantId, ctx.timezone, args.days];
    let where = `m.tenant_id = $1
      AND (m.created_at AT TIME ZONE $2) >= date_trunc('day', now() AT TIME ZONE $2) - make_interval(days => $3 - 1)`;
    if (args.query) {
      params.push(likePattern(args.query));
      where += ` AND (p.name ILIKE $${params.length} ESCAPE '\\' OR p.sku ILIKE $${params.length} ESCAPE '\\')`;
    }
    if (args.type) {
      params.push(args.type);
      where += ` AND m.type = $${params.length}`;
    }
    params.push(args.limit + 1);
    const { rows } = await query(
      `SELECT m.type, m.quantity, m.before_qty, m.after_qty, m.note, m.ref_type, m.created_at,
              p.name AS product, p.sku,
              count(*) OVER ()::int AS total_rows
         FROM stock_movements m
         JOIN products p ON p.id = m.product_id AND p.tenant_id = m.tenant_id
        WHERE ${where}
        ORDER BY m.created_at DESC, m.id DESC
        LIMIT $${params.length}`,
      params
    );
    return {
      days: args.days,
      total_rows: n(rows[0]?.total_rows),
      rows: rows.slice(0, args.limit).map((r) => ({
        date: iso(r.created_at),
        product: r.product,
        sku: r.sku,
        type: r.type,
        quantity: n(r.quantity),
        before: n(r.before_qty),
        after: n(r.after_qty),
        note: r.note || null,
        ref_type: r.ref_type || null,
      })),
      truncated: rows.length > args.limit,
    };
  },
};

// ------------------------------------------------------------------ inventory_valuation
const inventoryValuation = {
  name: 'inventory_valuation',
  title: 'Inventory valuation',
  description: 'Value the active inventory at cost and retail price, with the highest-value items.',
  roles: ['owner', 'admin', 'manager'],
  parameters: { type: 'object', properties: {}, additionalProperties: false },
  summarize: () => 'Inventory valuation',
  handler: async (ctx) => {
    const [totalsRes, topRes] = await Promise.all([
      query(
        `SELECT count(*)::int AS active_products,
                COALESCE(sum(on_hand), 0)::int AS units_on_hand,
                COALESCE(sum(on_hand * cost_price), 0)::float8 AS stock_value_cost,
                COALESCE(sum(on_hand * sell_price), 0)::float8 AS retail_value
           FROM products WHERE tenant_id = $1 AND status = 'active'`,
        [ctx.tenantId]
      ),
      query(
        `SELECT name, sku, on_hand, cost_price::float8 AS cost_price,
                (on_hand * cost_price)::float8 AS stock_value_cost
           FROM products
          WHERE tenant_id = $1 AND status = 'active' AND on_hand > 0
          ORDER BY stock_value_cost DESC, name ASC
          LIMIT 5`,
        [ctx.tenantId]
      ),
    ]);
    const t = totalsRes.rows[0] || {};
    return {
      totals: {
        active_products: n(t.active_products),
        units_on_hand: n(t.units_on_hand),
        stock_value_cost: round2(t.stock_value_cost),
        retail_value: round2(t.retail_value),
      },
      top_items: topRes.rows.map((r) => ({
        name: r.name,
        sku: r.sku,
        onHand: n(r.on_hand),
        costPrice: round2(r.cost_price),
        stock_value_cost: round2(r.stock_value_cost),
      })),
      note: 'Uses current on_hand multiplied by product cost_price / sell_price.',
    };
  },
};

// ------------------------------------------------------------------ dead_stock
const deadStock = {
  name: 'dead_stock',
  title: 'Dead stock',
  description: 'Find active products that still have stock on hand but have had no sales in the last N days (default 60).',
  roles: ['owner', 'admin', 'manager'],
  parameters: {
    type: 'object',
    properties: {
      days: { type: 'integer', minimum: 7, maximum: 365, default: 60 },
      limit: { type: 'integer', minimum: 1, maximum: 25, default: 10 },
    },
    additionalProperties: false,
  },
  summarize: (args) => `Dead stock · ${args.days || 60} days`,
  handler: async (ctx, args) => {
    const days = args.days || 60;
    const { rows } = await query(
      `SELECT p.id, p.name, p.sku, p.unit, p.on_hand,
              (p.on_hand * p.cost_price)::float8 AS stock_value_cost,
              max(o.created_at) FILTER (WHERE ${NON_CANCELLED}) AS last_sold_at,
              count(*) OVER ()::int AS total_dead
         FROM products p
         LEFT JOIN order_items oi ON oi.product_id = p.id AND oi.tenant_id = p.tenant_id
         LEFT JOIN orders o ON o.id = oi.order_id AND o.tenant_id = oi.tenant_id
        WHERE p.tenant_id = $1 AND p.status = 'active' AND p.on_hand > 0
        GROUP BY p.id, p.name, p.sku, p.unit, p.on_hand, p.cost_price
       HAVING max(o.created_at) FILTER (WHERE ${NON_CANCELLED}) IS NULL
           OR ((max(o.created_at) FILTER (WHERE ${NON_CANCELLED})) AT TIME ZONE $2)
                < date_trunc('day', now() AT TIME ZONE $2) - make_interval(days => $3 - 1)
        ORDER BY stock_value_cost DESC, p.on_hand DESC, p.name ASC
        LIMIT $4`,
      [ctx.tenantId, ctx.timezone, days, args.limit + 1]
    );
    const now = Date.now();
    return {
      days,
      total_dead: n(rows[0]?.total_dead),
      rows: rows.slice(0, args.limit).map((r) => ({
        name: r.name,
        sku: r.sku,
        unit: r.unit,
        onHand: n(r.on_hand),
        stock_value_cost: round2(r.stock_value_cost),
        last_sold_at: iso(r.last_sold_at),
        days_since_last_sale: r.last_sold_at ? Math.max(0, Math.floor((now - new Date(r.last_sold_at).getTime()) / 86400000)) : null,
      })),
      truncated: rows.length > args.limit,
      note: 'Active products with stock > 0 and no non-cancelled sale in the period.',
    };
  },
};

// ------------------------------------------------------------------ forecast
const forecast = {
  name: 'forecast',
  title: 'Demand forecast',
  description: 'Forecast demand for one product over 7, 14 or 30 days using the statistical forecast engine, with days of stock left and suggested reorder quantity.',
  roles: ['owner', 'admin', 'manager'],
  parameters: {
    type: 'object',
    properties: {
      productQuery: { type: 'string', minLength: 1, maxLength: 100 },
      horizon: { type: 'integer', enum: [7, 14, 30], default: 14 },
    },
    required: ['productQuery'],
    additionalProperties: false,
  },
  summarize: (args) => `Forecast · ${args.productQuery} (${args.horizon || 14}d)`,
  handler: async (ctx, args) => {
    const p = await resolveProduct(ctx.tenantId, { query: args.productQuery });
    const horizon = args.horizon || 14;
    const res = await forecastService.forecast(ctx.tenantId, p.id, horizon);
    return {
      product: {
        id: res.product.id,
        name: res.product.name,
        sku: res.product.sku,
        unit: res.product.unit,
        onHand: n(res.product.on_hand),
        reorderLevel: n(res.product.reorder_level),
      },
      horizon,
      model: res.model,
      cold_start: res.coldStart,
      non_zero_days: res.nonZeroDays,
      metrics: {
        mae: res.metrics.mae,
        mape: res.metrics.mape,
        smape: res.metrics.smape,
        mase: res.metrics.mase,
        wape: res.metrics.wape,
        rmse: res.metrics.rmse,
        sigma_daily: res.metrics.sigmaDaily,
        avg_daily_demand: res.metrics.avgDailyDemand,
        forecast_demand: res.metrics.forecastDemand,
        days_of_stock_left: res.metrics.daysOfStockLeft,
        suggested_reorder_qty: res.metrics.suggestedReorderQty,
        safety_stock: res.metrics.safetyStock,
        lead_time_days: res.metrics.leadTimeDays,
        service_level: res.metrics.serviceLevel,
      },
      backtest: res.backtest,
      note: 'Statistical forecast from up to 120 days of sales history. Candidate models are compared on a holdout backtest and the best WAPE wins. Low active sales days means a rough estimate.',
    };
  },
};

// ------------------------------------------------------------------ reorder_suggestions
const reorderSuggestions = {
  name: 'reorder_suggestions',
  title: 'Reorder suggestions',
  description: 'Get prioritized restock suggestions based on 30-day demand velocity, current stock and safety stock.',
  roles: ['owner', 'admin', 'manager'],
  parameters: {
    type: 'object',
    properties: {
      limit: { type: 'integer', minimum: 1, maximum: 20, default: 8 },
      urgency: { type: 'string', enum: ['High', 'Medium', 'Low'] },
    },
    additionalProperties: false,
  },
  summarize: (args) => `Reorder suggestions${args.urgency ? ` · ${args.urgency}` : ''}`,
  handler: async (ctx, args) => {
    const res = await forecastService.reorderSuggestions(ctx.tenantId);
    let list = res.suggestions || [];
    if (args.urgency) list = list.filter((s) => s.urgency === args.urgency);
    return {
      total_suggestions: list.length,
      high_urgency: list.filter((s) => s.urgency === 'High').length,
      medium_urgency: list.filter((s) => s.urgency === 'Medium').length,
      rows: list.slice(0, args.limit).map((s) => ({
        name: s.name,
        sku: s.sku,
        unit: s.unit,
        onHand: s.onHand,
        days_of_stock_left: s.daysOfStockLeft,
        sold_30d: s.sold30d,
        suggested_reorder_qty: s.suggestedReorderQty,
        urgency: s.urgency,
        cold_start: s.coldStart,
        estimated_cost: s.estimatedCost,
      })),
      truncated: list.length > args.limit,
      note: 'Based on a backtest-selected demand forecast (14 days) + statistical safety stock (service level x demand sigma x sqrt(lead time)) minus on-hand stock.',
    };
  },
};

// ------------------------------------------------------------------ anomalies
const anomalies = {
  name: 'anomalies',
  title: 'Anomalies',
  description: 'Detect unusual activity in the last 30 days: abnormally large orders and large negative stock adjustments/damages.',
  roles: ['owner', 'admin', 'manager'],
  parameters: { type: 'object', properties: {}, additionalProperties: false },
  summarize: () => 'Anomaly detection',
  handler: async (ctx) => {
    const res = await forecastService.anomalies(ctx.tenantId);
    return {
      large_orders: (res.largeOrders || []).map((o) => ({
        order_no: o.orderNo,
        total: round2(o.total),
        avg_total: round2(o.avgTotal),
        created_at: iso(o.createdAt),
      })),
      stock_drops: (res.stockDrops || []).map((m) => ({
        product: m.productName,
        sku: m.sku,
        type: m.type,
        quantity: n(m.quantity),
        note: m.note || null,
        created_at: iso(m.createdAt),
      })),
      narrative: res.narrative || null,
      note: 'Large order = total > average + 2.2 standard deviations. Stock drop = DAMAGE/ADJUSTMENT of -10 or more units in the last 30 days.',
    };
  },
};

module.exports = [
  findProduct,
  productDetails,
  stockStatus,
  lowStock,
  stockMovements,
  inventoryValuation,
  deadStock,
  forecast,
  reorderSuggestions,
  anomalies,
];
