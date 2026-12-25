// Deterministic SQL analytics tools. Every query is tenant-scoped from server context.
const { query } = require('../../../config/db');
const { likePattern, splitTokens } = require('../../../utils/like');
const { PERIOD_KEYS, periodPredicate, periodLabel } = require('../periods');

const NON_CANCELLED = "o.status NOT IN ('CANCELLED','RETURNED')";
const ORDER_STATUSES = ['DRAFT', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED'];

const n = (v) => Number(v || 0);
const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const iso = (d) => (d ? new Date(d).toISOString() : null);

const periodProp = {
  type: 'string',
  enum: PERIOD_KEYS,
  default: 'this_month',
};

// ------------------------------------------------------------------ sales_summary
const salesSummary = {
  name: 'sales_summary',
  title: 'Sales summary',
  description:
    'Get revenue, order count, average order value and pending orders for a period (today, yesterday, this/last week, this/last month, last 7/30/90 days, this year, all time).',
  roles: ['owner', 'admin', 'manager'],
  parameters: {
    type: 'object',
    properties: { period: periodProp },
    additionalProperties: false,
  },
  summarize: (args) => `Sales summary · ${periodLabel(args.period || 'this_month')}`,
  handler: async (ctx, args) => {
    const pred = periodPredicate(args.period, '$2');
    const { rows } = await query(
      `SELECT
         count(*) FILTER (WHERE ${NON_CANCELLED})::int AS orders,
         COALESCE(sum(total) FILTER (WHERE ${NON_CANCELLED}), 0)::float8 AS revenue,
         COALESCE(avg(total) FILTER (WHERE ${NON_CANCELLED}), 0)::float8 AS avg_order_value,
         COALESCE(sum(subtotal) FILTER (WHERE ${NON_CANCELLED}), 0)::float8 AS subtotal,
         COALESCE(sum(discount) FILTER (WHERE ${NON_CANCELLED}), 0)::float8 AS discount,
         COALESCE(sum(tax) FILTER (WHERE ${NON_CANCELLED}), 0)::float8 AS tax,
         count(*) FILTER (WHERE o.status IN ('CONFIRMED','PROCESSING'))::int AS pending_orders,
         count(*) FILTER (WHERE o.status = 'CANCELLED')::int AS cancelled_orders
       FROM orders o
      WHERE o.tenant_id = $1 AND ${pred}`,
      [ctx.tenantId, ctx.timezone]
    );
    const r = rows[0] || {};
    return {
      period: { key: args.period, label: periodLabel(args.period) },
      metrics: {
        orders: n(r.orders),
        revenue: round2(r.revenue),
        avg_order_value: round2(r.avg_order_value),
        subtotal: round2(r.subtotal),
        discount: round2(r.discount),
        tax: round2(r.tax),
        pending_orders: n(r.pending_orders),
        cancelled_orders: n(r.cancelled_orders),
      },
      note: 'Revenue excludes CANCELLED and RETURNED orders. Weeks start on Monday. Amounts include tax.',
    };
  },
};

// ------------------------------------------------------------------ compare_periods
const comparePeriods = {
  name: 'compare_periods',
  title: 'Period comparison',
  description:
    'Compare sales performance between two periods (revenue, orders, units sold or average order value) and get the absolute and percentage change.',
  roles: ['owner', 'admin', 'manager'],
  parameters: {
    type: 'object',
    properties: {
      metric: { type: 'string', enum: ['revenue', 'orders', 'units', 'avg_order_value'], default: 'revenue' },
      periodA: { ...periodProp },
      periodB: { ...periodProp, default: 'last_month' },
    },
    additionalProperties: false,
  },
  summarize: (args) => `Compare ${args.metric || 'revenue'} · ${periodLabel(args.periodA)} vs ${periodLabel(args.periodB)}`,
  handler: async (ctx, args) => {
    const predA = periodPredicate(args.periodA, '$2');
    const predB = periodPredicate(args.periodB, '$2');
    let a = 0;
    let b = 0;
    if (args.metric === 'units') {
      const { rows } = await query(
        `SELECT
           COALESCE(sum(oi.qty) FILTER (WHERE ${NON_CANCELLED} AND ${predA}), 0)::float8 AS a,
           COALESCE(sum(oi.qty) FILTER (WHERE ${NON_CANCELLED} AND ${predB}), 0)::float8 AS b
         FROM orders o
         JOIN order_items oi ON oi.order_id = o.id AND oi.tenant_id = o.tenant_id
        WHERE o.tenant_id = $1`,
        [ctx.tenantId, ctx.timezone]
      );
      a = n(rows[0]?.a);
      b = n(rows[0]?.b);
    } else {
      const aExpr = args.metric === 'orders' ? 'count(*)' : args.metric === 'avg_order_value' ? 'avg(o.total)' : 'sum(o.total)';
      const { rows } = await query(
        `SELECT
           COALESCE(${aExpr} FILTER (WHERE ${NON_CANCELLED} AND ${predA}), 0)::float8 AS a,
           COALESCE(${aExpr} FILTER (WHERE ${NON_CANCELLED} AND ${predB}), 0)::float8 AS b
         FROM orders o
        WHERE o.tenant_id = $1`,
        [ctx.tenantId, ctx.timezone]
      );
      a = n(rows[0]?.a);
      b = n(rows[0]?.b);
    }
    const isMoney = args.metric === 'revenue' || args.metric === 'avg_order_value';
    const delta = round2(a - b);
    const pct = b === 0 ? null : round2(((a - b) / b) * 100);
    return {
      metric: args.metric,
      periodA: { key: args.periodA, label: periodLabel(args.periodA), value: round2(a) },
      periodB: { key: args.periodB, label: periodLabel(args.periodB), value: round2(b) },
      delta,
      pct_change: pct,
      note: isMoney
        ? 'Change is periodA minus periodB; pct_change is null when periodB is zero. Excludes CANCELLED and RETURNED orders.'
        : 'Change is periodA minus periodB; pct_change is null when periodB is zero.',
    };
  },
};

// ------------------------------------------------------------------ top_products
const topProducts = {
  name: 'top_products',
  title: 'Top products',
  description: 'List the best-selling products for a period ranked by revenue or units sold.',
  roles: ['owner', 'admin', 'manager'],
  parameters: {
    type: 'object',
    properties: {
      period: periodProp,
      limit: { type: 'integer', minimum: 1, maximum: 20, default: 5 },
      metric: { type: 'string', enum: ['revenue', 'units'], default: 'revenue' },
    },
    additionalProperties: false,
  },
  summarize: (args) => `Top products · ${periodLabel(args.period || 'this_month')}`,
  handler: async (ctx, args) => {
    const pred = periodPredicate(args.period, '$2');
    const orderBy = args.metric === 'units' ? 'units DESC, revenue DESC, p.name ASC' : 'revenue DESC, units DESC, p.name ASC';
    const { rows } = await query(
      `SELECT p.id AS product_id, p.name, p.sku,
              sum(oi.qty)::int AS units,
              COALESCE(sum(oi.line_total), 0)::float8 AS revenue
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id AND o.tenant_id = oi.tenant_id
         JOIN products p ON p.id = oi.product_id AND p.tenant_id = oi.tenant_id
        WHERE o.tenant_id = $1 AND ${NON_CANCELLED} AND ${pred}
        GROUP BY p.id, p.name, p.sku
        ORDER BY ${orderBy}
        LIMIT $3`,
      [ctx.tenantId, ctx.timezone, args.limit + 1]
    );
    const truncated = rows.length > args.limit;
    const out = rows.slice(0, args.limit).map((r, i) => ({
      rank: i + 1,
      product_id: r.product_id,
      name: r.name,
      sku: r.sku,
      units: n(r.units),
      revenue: round2(r.revenue),
    }));
    return {
      period: { key: args.period, label: periodLabel(args.period) },
      metric: args.metric,
      rows: out,
      truncated,
      note: 'Revenue is pre-tax item revenue (line_total) from non-cancelled/non-returned orders.',
    };
  },
};

// ------------------------------------------------------------------ top_customers
const topCustomers = {
  name: 'top_customers',
  title: 'Top customers',
  description: 'List the highest-spending customers for a period with order counts and total revenue.',
  roles: ['owner', 'admin', 'manager'],
  parameters: {
    type: 'object',
    properties: {
      period: periodProp,
      limit: { type: 'integer', minimum: 1, maximum: 20, default: 5 },
    },
    additionalProperties: false,
  },
  summarize: (args) => `Top customers · ${periodLabel(args.period || 'this_month')}`,
  handler: async (ctx, args) => {
    const pred = periodPredicate(args.period, '$2');
    const { rows } = await query(
      `SELECT c.id AS customer_id, c.name,
              count(o.id)::int AS orders,
              COALESCE(sum(o.total), 0)::float8 AS revenue,
              max(o.created_at) AS last_order_at
         FROM customers c
         JOIN orders o ON o.customer_id = c.id AND o.tenant_id = c.tenant_id
        WHERE c.tenant_id = $1 AND ${NON_CANCELLED} AND ${pred}
        GROUP BY c.id, c.name
        ORDER BY revenue DESC, orders DESC, c.name ASC
        LIMIT $3`,
      [ctx.tenantId, ctx.timezone, args.limit + 1]
    );
    const truncated = rows.length > args.limit;
    return {
      period: { key: args.period, label: periodLabel(args.period) },
      rows: rows.slice(0, args.limit).map((r, i) => ({
        rank: i + 1,
        customer_id: r.customer_id,
        name: r.name,
        orders: n(r.orders),
        revenue: round2(r.revenue),
        last_order_at: iso(r.last_order_at),
      })),
      truncated,
      note: 'Revenue is order total from non-cancelled/non-returned orders.',
    };
  },
};

// ------------------------------------------------------------------ profit_summary (cost/margin -> manager+)
const profitSummary = {
  name: 'profit_summary',
  title: 'Profit summary',
  description:
    'Estimate gross profit for a period: net sales (pre-tax item revenue minus order discounts), COGS using current product cost price, gross profit and margin %.',
  roles: ['owner', 'admin', 'manager'],
  parameters: {
    type: 'object',
    properties: { period: periodProp },
    additionalProperties: false,
  },
  summarize: (args) => `Profit summary · ${periodLabel(args.period || 'this_month')}`,
  handler: async (ctx, args) => {
    const pred = periodPredicate(args.period, '$2');
    const [itemsRes, ordersRes] = await Promise.all([
      query(
        `SELECT COALESCE(sum(oi.line_total), 0)::float8 AS item_revenue,
                COALESCE(sum(oi.qty * p.cost_price), 0)::float8 AS cogs,
                COALESCE(sum(oi.qty), 0)::int AS units
           FROM order_items oi
           JOIN orders o ON o.id = oi.order_id AND o.tenant_id = oi.tenant_id
           JOIN products p ON p.id = oi.product_id AND p.tenant_id = oi.tenant_id
          WHERE o.tenant_id = $1 AND ${NON_CANCELLED} AND ${pred}`,
        [ctx.tenantId, ctx.timezone]
      ),
      query(
        `SELECT count(*)::int AS orders,
                COALESCE(sum(o.discount), 0)::float8 AS discounts
           FROM orders o
          WHERE o.tenant_id = $1 AND ${NON_CANCELLED} AND ${pred}`,
        [ctx.tenantId, ctx.timezone]
      ),
    ]);
    const itemRevenue = n(itemsRes.rows[0]?.item_revenue);
    const cogs = n(itemsRes.rows[0]?.cogs);
    const discounts = n(ordersRes.rows[0]?.discounts);
    const revenueNet = round2(itemRevenue - discounts);
    const grossProfit = round2(revenueNet - cogs);
    const marginPct = revenueNet > 0 ? round2((grossProfit / revenueNet) * 100) : 0;
    return {
      period: { key: args.period, label: periodLabel(args.period) },
      revenue_net: revenueNet,
      item_revenue: round2(itemRevenue),
      discounts: round2(discounts),
      cogs: round2(cogs),
      gross_profit: grossProfit,
      margin_pct: marginPct,
      units: n(itemsRes.rows[0]?.units),
      orders: n(ordersRes.rows[0]?.orders),
      note: 'Gross profit estimate: net sales = pre-tax item revenue minus order discounts; COGS uses current product cost price (excludes taxes, shipping and overheads).',
    };
  },
};

// ------------------------------------------------------------------ product_profit
const productProfit = {
  name: 'product_profit',
  title: 'Product profit',
  description:
    'Rank individual products by gross profit or margin (highest or lowest) for a period. Use when asked for the most profitable, least profitable, or best/worst margin product.',
  roles: ['owner', 'admin', 'manager'],
  parameters: {
    type: 'object',
    properties: {
      period: { type: 'string', enum: PERIOD_KEYS, default: 'this_month' },
      sort: { type: 'string', enum: ['highest', 'lowest'], default: 'highest' },
      limit: { type: 'integer', minimum: 1, maximum: 20, default: 10 },
    },
    additionalProperties: false,
  },
  summarize: (args) => `${args.sort === 'lowest' ? 'Least' : 'Most'} profitable products · ${periodLabel(args.period)}`,
  handler: async (ctx, args) => {
    const pred = periodPredicate(args.period, '$2');
    const dir = args.sort === 'lowest' ? 'ASC' : 'DESC';
    const { rows } = await query(
      `SELECT p.id, p.name, p.sku,
              COALESCE(sum(oi.qty), 0)::int AS units,
              COALESCE(sum(oi.line_total), 0)::float8 AS revenue,
              COALESCE(sum(oi.qty * COALESCE(p.cost_price, 0)), 0)::float8 AS cogs,
              COALESCE(sum(oi.line_total) - sum(oi.qty * COALESCE(p.cost_price, 0)), 0)::float8 AS gross_profit
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id AND o.tenant_id = oi.tenant_id
         JOIN products p ON p.id = oi.product_id AND p.tenant_id = oi.tenant_id
        WHERE o.tenant_id = $1 AND ${NON_CANCELLED} AND ${pred}
        GROUP BY p.id, p.name, p.sku
        HAVING COALESCE(sum(oi.qty), 0) > 0
        ORDER BY gross_profit ${dir}, revenue ${dir}
        LIMIT $3`,
      [ctx.tenantId, ctx.timezone, args.limit + 1]
    );
    const truncated = rows.length > args.limit;
    const list = rows.slice(0, args.limit).map((r, i) => {
      const revenue = round2(r.revenue);
      const cogs = round2(r.cogs);
      const grossProfit = round2(r.gross_profit);
      const marginPct = revenue > 0 ? round2((grossProfit / revenue) * 100) : 0;
      return {
        rank: i + 1,
        name: r.name,
        sku: r.sku,
        units: n(r.units),
        revenue,
        cogs,
        gross_profit: grossProfit,
        margin_pct: marginPct,
      };
    });
    return {
      period: { key: args.period, label: periodLabel(args.period) },
      sort: args.sort,
      rows: list,
      row_count: list.length,
      truncated,
      note: 'Gross profit per product = item revenue minus (qty × current product cost price). Excludes cancelled/returned orders, discounts, taxes and overheads.',
    };
  },
};

// ------------------------------------------------------------------ receivables
const receivables = {
  name: 'receivables',
  title: 'Receivables',
  description:
    'Show outstanding customer payments: unpaid and partially paid orders, total outstanding amount and the customers who owe the most.',
  roles: ['owner', 'admin', 'manager'],
  parameters: {
    type: 'object',
    properties: { limit: { type: 'integer', minimum: 1, maximum: 20, default: 10 } },
    additionalProperties: false,
  },
  summarize: () => 'Outstanding receivables',
  handler: async (ctx, args) => {
    const [totalsRes, rowsRes] = await Promise.all([
      query(
        `SELECT
           COALESCE(sum(total), 0)::float8 AS outstanding_total,
           count(*) FILTER (WHERE payment_status = 'UNPAID')::int AS unpaid_orders,
           count(*) FILTER (WHERE payment_status = 'PARTIAL')::int AS partial_orders,
           COALESCE(sum(total) FILTER (WHERE payment_status = 'UNPAID'), 0)::float8 AS unpaid_total,
           COALESCE(sum(total) FILTER (WHERE payment_status = 'PARTIAL'), 0)::float8 AS partial_total
         FROM orders o
        WHERE o.tenant_id = $1 AND ${NON_CANCELLED} AND o.payment_status IN ('UNPAID','PARTIAL')`,
        [ctx.tenantId]
      ),
      query(
        `SELECT COALESCE(c.name, 'Walk-in') AS customer,
                count(o.id)::int AS orders,
                COALESCE(sum(o.total), 0)::float8 AS outstanding,
                min(o.created_at) AS oldest_order_at
           FROM orders o
           LEFT JOIN customers c ON c.id = o.customer_id AND c.tenant_id = o.tenant_id
          WHERE o.tenant_id = $1 AND ${NON_CANCELLED} AND o.payment_status IN ('UNPAID','PARTIAL')
          GROUP BY COALESCE(c.name, 'Walk-in')
          ORDER BY outstanding DESC
          LIMIT $2`,
        [ctx.tenantId, args.limit + 1]
      ),
    ]);
    const t = totalsRes.rows[0] || {};
    const truncated = rowsRes.rows.length > args.limit;
    return {
      totals: {
        outstanding_total: round2(t.outstanding_total),
        unpaid_orders: n(t.unpaid_orders),
        partial_orders: n(t.partial_orders),
        unpaid_total: round2(t.unpaid_total),
        partial_total: round2(t.partial_total),
      },
      rows: rowsRes.rows.slice(0, args.limit).map((r) => ({
        customer: r.customer,
        orders: n(r.orders),
        outstanding: round2(r.outstanding),
        oldest_order_at: iso(r.oldest_order_at),
      })),
      truncated,
      note: 'Outstanding counts full order total for UNPAID orders; partially paid orders are counted at full order total because paid amounts are not stored. Excludes CANCELLED/RETURNED orders.',
    };
  },
};

// ------------------------------------------------------------------ customer_summary
const customerSummary = {
  name: 'customer_summary',
  title: 'Customer summary',
  description:
    'List customers or look up a specific customer with name, phone number, email, orders, total spend, outstanding amount, and last order. Omit customerQuery to list customers (up to limit).',
  roles: ['owner', 'admin', 'manager'],
  parameters: {
    type: 'object',
    properties: {
      customerQuery: { type: 'string', minLength: 1, maxLength: 100 },
      limit: { type: 'integer', minimum: 1, maximum: 50, default: 10 },
    },
    additionalProperties: false,
  },
  summarize: (args) => (args.customerQuery ? `Customer · ${args.customerQuery}` : 'Customer summary'),
  handler: async (ctx, args) => {
    const params = [ctx.tenantId];
    let where = 'c.tenant_id = $1';
    if (args.customerQuery) {
      const tokens = splitTokens(args.customerQuery, 6);
      for (const t of (tokens.length ? tokens : [args.customerQuery])) {
        params.push(likePattern(t));
        const p = `$${params.length}`;
        where += ` AND (c.name ILIKE ${p} ESCAPE '\\' OR c.phone ILIKE ${p} ESCAPE '\\' OR COALESCE(c.email,'') ILIKE ${p} ESCAPE '\\')`;
      }
    }
    params.push(args.limit + 1);
    const limitParam = `$${params.length}`;
    const { rows } = await query(
      `SELECT c.id, c.name, c.phone, c.email,
              COALESCE(s.orders, 0)::int AS orders,
              COALESCE(s.total_spend, 0)::float8 AS total_spend,
              COALESCE(s.outstanding, 0)::float8 AS outstanding,
              s.last_order_at,
              count(*) OVER ()::int AS total_matches
         FROM customers c
         LEFT JOIN LATERAL (
           SELECT count(*) FILTER (WHERE ${NON_CANCELLED})::int AS orders,
                  COALESCE(sum(o.total) FILTER (WHERE ${NON_CANCELLED}), 0)::float8 AS total_spend,
                  COALESCE(sum(o.total) FILTER (WHERE ${NON_CANCELLED} AND o.payment_status IN ('UNPAID','PARTIAL')), 0)::float8 AS outstanding,
                  max(o.created_at) FILTER (WHERE ${NON_CANCELLED}) AS last_order_at
             FROM orders o
            WHERE o.tenant_id = c.tenant_id AND o.customer_id = c.id
         ) s ON TRUE
        WHERE ${where}
        ORDER BY total_spend DESC, c.name ASC
        LIMIT ${limitParam}`,
      params
    );
    const truncated = rows.length > args.limit;
    const totalMatches = n(rows[0]?.total_matches);
    return {
      query: args.customerQuery || null,
      total_customers: args.customerQuery ? totalMatches : totalMatches,
      customers: rows.slice(0, args.limit).map((r) => ({
        customer_id: r.id,
        name: r.name,
        phone: r.phone || null,
        email: r.email || null,
        orders: n(r.orders),
        total_spend: round2(r.total_spend),
        outstanding: round2(r.outstanding),
        last_order_at: iso(r.last_order_at),
      })),
      truncated,
      note: 'Lifetime values exclude CANCELLED/RETURNED orders. Outstanding includes UNPAID and PARTIAL orders at full total.',
    };
  },
};

// ------------------------------------------------------------------ pending_orders
const pendingOrders = {
  name: 'pending_orders',
  title: 'Pending orders',
  description: 'List pending orders (status CONFIRMED or PROCESSING) with customer, value and age in days.',
  roles: ['owner', 'admin', 'manager'],
  parameters: {
    type: 'object',
    properties: { limit: { type: 'integer', minimum: 1, maximum: 30, default: 10 } },
    additionalProperties: false,
  },
  summarize: () => 'Pending orders',
  handler: async (ctx, args) => {
    const { rows } = await query(
      `SELECT o.id, o.order_no, o.status, o.payment_status, o.total::float8 AS total,
              o.created_at, COALESCE(c.name, 'Walk-in') AS customer,
              count(*) OVER ()::int AS total_pending,
              COALESCE(sum(o.total) OVER (), 0)::float8 AS total_value
         FROM orders o
         LEFT JOIN customers c ON c.id = o.customer_id AND c.tenant_id = o.tenant_id
        WHERE o.tenant_id = $1 AND o.status IN ('CONFIRMED','PROCESSING')
        ORDER BY o.created_at ASC, o.order_no ASC
        LIMIT $2`,
      [ctx.tenantId, args.limit + 1]
    );
    const now = Date.now();
    const truncated = rows.length > args.limit;
    return {
      total_pending: n(rows[0]?.total_pending),
      total_value: round2(rows[0]?.total_value),
      rows: rows.slice(0, args.limit).map((r) => ({
        order_id: r.id,
        order_no: r.order_no,
        customer: r.customer,
        status: r.status,
        payment_status: r.payment_status,
        total: round2(r.total),
        created_at: iso(r.created_at),
        age_days: Math.max(0, Math.floor((now - new Date(r.created_at).getTime()) / 86400000)),
      })),
      truncated,
      note: 'Pending = status CONFIRMED or PROCESSING, ordered oldest first.',
    };
  },
};

// ------------------------------------------------------------------ order_lookup
const orderLookup = {
  name: 'order_lookup',
  title: 'Order lookup',
  description:
    'Look up an order by order number (e.g. ORD-2026-0001) with its line items, or find recent orders filtered by customer name and/or status.',
  roles: ['owner', 'admin', 'manager'],
  parameters: {
    type: 'object',
    properties: {
      orderNo: { type: 'string', minLength: 1, maxLength: 40 },
      customerQuery: { type: 'string', minLength: 1, maxLength: 100 },
      status: { type: 'string', enum: ORDER_STATUSES },
      limit: { type: 'integer', minimum: 1, maximum: 20, default: 5 },
    },
    additionalProperties: false,
  },
  summarize: (args) => (args.orderNo ? `Order ${args.orderNo}` : 'Order lookup'),
  handler: async (ctx, args) => {
    if (args.orderNo) {
      const { rows } = await query(
        `SELECT o.id, o.order_no, o.status, o.payment_status, o.subtotal::float8 AS subtotal,
                o.discount::float8 AS discount, o.tax::float8 AS tax, o.total::float8 AS total,
                o.created_at, COALESCE(c.name, 'Walk-in') AS customer
           FROM orders o
           LEFT JOIN customers c ON c.id = o.customer_id AND c.tenant_id = o.tenant_id
          WHERE o.tenant_id = $1 AND o.order_no ILIKE $2 ESCAPE '\\'
          ORDER BY (upper(o.order_no) = upper($3)) DESC, (o.order_no ILIKE $4 ESCAPE '\\') DESC, o.created_at DESC
          LIMIT 5`,
        [ctx.tenantId, likePattern(args.orderNo), args.orderNo, likePattern(`${args.orderNo}%`)]
      );
      if (!rows.length) return { order: null, other_matches: 0, note: 'No order matched that order number.' };
      const top = rows[0];
      const itemsRes = await query(
        `SELECT p.name, p.sku, oi.qty, oi.unit_price::float8 AS unit_price, oi.line_total::float8 AS line_total
           FROM order_items oi
           JOIN products p ON p.id = oi.product_id AND p.tenant_id = oi.tenant_id
          WHERE oi.order_id = $1 AND oi.tenant_id = $2
          ORDER BY p.name ASC
          LIMIT 30`,
        [top.id, ctx.tenantId]
      );
      return {
        order: {
          order_id: top.id,
          order_no: top.order_no,
          status: top.status,
          payment_status: top.payment_status,
          customer: top.customer,
          subtotal: round2(top.subtotal),
          discount: round2(top.discount),
          tax: round2(top.tax),
          total: round2(top.total),
          created_at: iso(top.created_at),
          items: itemsRes.rows.map((it) => ({
            name: it.name,
            sku: it.sku,
            qty: n(it.qty),
            unit_price: round2(it.unit_price),
            line_total: round2(it.line_total),
          })),
        },
        other_matches: rows.length - 1,
      };
    }

    const params = [ctx.tenantId];
    let where = 'o.tenant_id = $1';
    if (args.customerQuery) {
      const tokens = splitTokens(args.customerQuery, 6);
      for (const t of (tokens.length ? tokens : [args.customerQuery])) {
        params.push(likePattern(t));
        where += ` AND COALESCE(c.name, 'Walk-in') ILIKE $${params.length} ESCAPE '\\'`;
      }
    }
    if (args.status) {
      params.push(args.status);
      where += ` AND o.status = $${params.length}`;
    }
    params.push(args.limit + 1);
    const { rows } = await query(
      `SELECT o.id, o.order_no, o.status, o.payment_status, o.total::float8 AS total,
              o.created_at, COALESCE(c.name, 'Walk-in') AS customer
         FROM orders o
         LEFT JOIN customers c ON c.id = o.customer_id AND c.tenant_id = o.tenant_id
        WHERE ${where}
        ORDER BY o.created_at DESC, o.order_no DESC
        LIMIT $${params.length}`,
      params
    );
    const mapped = rows.slice(0, args.limit).map((r) => ({
      order_id: r.id,
      order_no: r.order_no,
      customer: r.customer,
      status: r.status,
      payment_status: r.payment_status,
      total: round2(r.total),
      created_at: iso(r.created_at),
    }));
    return {
      order: null,
      count: mapped.length,
      orders: mapped,
      truncated: rows.length > args.limit,
    };
  },
};

module.exports = [
  salesSummary,
  comparePeriods,
  topProducts,
  topCustomers,
  profitSummary,
  productProfit,
  receivables,
  customerSummary,
  pendingOrders,
  orderLookup,
];
