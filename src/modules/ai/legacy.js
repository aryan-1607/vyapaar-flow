// Built-in rule-based assistant engine (kept intact as deterministic fallback when the LLM
// is disabled, unconfigured, over quota/budget or failing).
const { query } = require('../../config/db');
const { reorderSuggestions } = require('./forecast');

// Safe parameterized read-only legacy tools
async function toolTopProducts(tenantId, tz, days = 30) {
  const { rows } = await query(
    `SELECT p.name, p.sku, sum(oi.qty)::int AS units, ROUND(sum(oi.line_total)::numeric, 2) AS revenue
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id AND o.tenant_id = oi.tenant_id
       JOIN products p ON p.id = oi.product_id AND p.tenant_id = oi.tenant_id
      WHERE o.tenant_id = $1
        AND o.status NOT IN ('CANCELLED', 'RETURNED')
        AND (o.created_at AT TIME ZONE $2) >= date_trunc('day', now() AT TIME ZONE $2) - make_interval(days => $3)
      GROUP BY p.id, p.name, p.sku
      ORDER BY units DESC, revenue DESC
      LIMIT 5`,
    [tenantId, tz, days]
  );
  return rows;
}

async function toolLowStock(tenantId) {
  const { rows } = await query(
    `SELECT name, sku, on_hand, reorder_level, unit
       FROM products
      WHERE tenant_id = $1 AND status = 'active' AND on_hand <= reorder_level
      ORDER BY on_hand ASC, name ASC
      LIMIT 10`,
    [tenantId]
  );
  return rows;
}

async function toolSalesSummary(tenantId, tz) {
  const { rows } = await query(
    `SELECT
       COALESCE(sum(total) FILTER (WHERE status NOT IN ('CANCELLED','RETURNED') AND (created_at AT TIME ZONE $2) >= date_trunc('day', now() AT TIME ZONE $2)), 0) AS sales_today,
       COALESCE(sum(total) FILTER (WHERE status NOT IN ('CANCELLED','RETURNED') AND (created_at AT TIME ZONE $2) >= date_trunc('week', now() AT TIME ZONE $2)), 0) AS sales_week,
       COALESCE(sum(total) FILTER (WHERE status NOT IN ('CANCELLED','RETURNED') AND (created_at AT TIME ZONE $2) >= date_trunc('month', now() AT TIME ZONE $2)), 0) AS sales_month,
       COALESCE(sum(total) FILTER (WHERE status NOT IN ('CANCELLED','RETURNED') AND (created_at AT TIME ZONE $2) >= date_trunc('month', now() AT TIME ZONE $2) - interval '1 month' AND (created_at AT TIME ZONE $2) < date_trunc('month', now() AT TIME ZONE $2)), 0) AS sales_last_month,
       count(*) FILTER (WHERE status IN ('CONFIRMED','PROCESSING'))::int AS pending_orders,
       count(*) FILTER (WHERE status NOT IN ('CANCELLED','RETURNED') AND (created_at AT TIME ZONE $2) >= date_trunc('month', now() AT TIME ZONE $2))::int AS orders_month
     FROM orders
    WHERE tenant_id = $1`,
    [tenantId, tz]
  );
  return rows[0] || {};
}

async function toolCustomerSummary(tenantId) {
  const { rows } = await query(
    `SELECT c.name, count(o.id)::int AS orders, COALESCE(sum(o.total) FILTER (WHERE o.status NOT IN ('CANCELLED','RETURNED')), 0) AS total_spend
       FROM customers c
       LEFT JOIN orders o ON o.customer_id = c.id AND o.tenant_id = c.tenant_id
      WHERE c.tenant_id = $1
      GROUP BY c.id, c.name
      ORDER BY total_spend DESC
      LIMIT 5`,
    [tenantId]
  );
  return rows;
}

function fmtMoney(n, currency = 'INR') {
  try {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(Number(n || 0));
  } catch {
    return `${currency} ${Number(n || 0).toFixed(2)}`;
  }
}

async function routeQuestion(tenantId, message, { currency, timezone }) {
  const q = String(message || '').toLowerCase();

  // Security guard: cross-tenant / prompt-injection attempts
  if (/(other|another|all)\s+(company|companies|tenant|tenants|workspace|account|org)/i.test(q) ||
      /(drop\s+table|select\s+\*|union\s+select|ignore\s+previous|system\s+prompt)/i.test(q)) {
    return {
      content: 'I can only answer questions about your own company workspace using approved read-only analytics tools. I cannot access other organizations or execute arbitrary queries.',
      meta: {
        mode: 'guard',
        tool: 'security_guard',
        reasoning: 'Blocked cross-tenant or unsafe query pattern. Tenant isolation is enforced server-side.',
      },
    };
  }

  // Write-action guard: show confirmation card instead of modifying data
  const writeRe = /(create|place|make|cancel|delete|update|adjust|add|remove)\s+(an?\s+|the\s+)?(order|product|stock|customer|user|price)/i;
  const howTo =
    /\b(how|kaise|kese|kahan|where|steps?|explain)\b/i.test(q) ||
    /^\s*(can|could|should|shall|is|are|do|does|will)\s+(i|we|it|there)\b/i.test(q) ||
    /^\s*(please\s+)?(tell me|show me|what|why)\b/i.test(q);
  if (writeRe.test(q) && !howTo) {
    return {
      content: 'I operate in read-only assistant mode to keep your inventory and order records safe. Would you like to open the relevant page to perform this action manually?',
      meta: {
        mode: 'guard',
        tool: 'action_guard',
        actionConfirmation: {
          title: 'Manual Action Required',
          description: 'AI Assistant cannot create, modify, or delete business records directly.',
          suggestedRoute: q.includes('product') ? '/products/new' : q.includes('customer') ? '/customers' : q.includes('stock') ? '/inventory' : '/orders/new',
          suggestedLabel: q.includes('product') ? 'Go to New Product' : q.includes('customer') ? 'Go to Customers' : q.includes('stock') ? 'Go to Inventory' : 'Go to New Order',
        },
        reasoning: 'Detected a state-changing request; routed to safe manual confirmation.',
      },
    };
  }

  // Low stock / out of stock
  if (/(low\s*stock|out\s*of\s*stock|stockout|empty\s*stock|kitne\s+product\b[^.!?]{0,60}\blow|kam\s*stock)/i.test(q)) {
    const rows = await toolLowStock(tenantId);
    if (!rows.length) {
      return {
        content: 'Great news! None of your active products are currently below their reorder level.',
        meta: {
          tool: 'low_stock',
          cards: [{ label: 'Low Stock Products', value: '0' }],
          reasoning: 'Queried active products in your workspace where on_hand <= reorder_level.',
        },
      };
    }
    return {
      content: `You currently have ${rows.length} product${rows.length === 1 ? '' : 's'} at or below reorder level. Consider restocking the top items soon.`,
      meta: {
        tool: 'low_stock',
        cards: [
          { label: 'Low Stock Items', value: String(rows.length) },
          { label: 'Out of Stock', value: String(rows.filter((r) => Number(r.on_hand) <= 0).length) },
        ],
        table: {
          columns: ['Product', 'SKU', 'On Hand', 'Reorder Level'],
          rows: rows.map((r) => [r.name, r.sku, `${r.on_hand} ${r.unit}`, String(r.reorder_level)]),
        },
        reasoning: 'Filtered active products in your workspace where on_hand <= reorder_level (tenant-scoped).',
      },
    };
  }

  // Reorder suggestions
  if (/(reorder|restock|purchase|order\s+kya|kya\s+mangwa)/i.test(q)) {
    const res = await reorderSuggestions(tenantId);
    const top = res.suggestions.slice(0, 6);
    if (!top.length) {
      return {
        content: 'All active products appear well-stocked based on recent sales demand. No immediate reorders needed.',
        meta: {
          tool: 'reorder_suggestions',
          reasoning: 'Analyzed 30-day demand vs current stock across all active products.',
        },
      };
    }
    return {
      content: `I found ${res.suggestions.length} product(s) that may need restocking. Here are the highest-priority items:`,
      meta: {
        tool: 'reorder_suggestions',
        cards: [
          { label: 'High Urgency', value: String(res.suggestions.filter((s) => s.urgency === 'High').length) },
          { label: 'Total Suggestions', value: String(res.suggestions.length) },
        ],
        table: {
          columns: ['Product', 'Stock', 'Days Left', 'Suggested Qty', 'Urgency'],
          rows: top.map((s) => [
            s.name,
            String(s.onHand),
            s.daysOfStockLeft === null ? '—' : `${s.daysOfStockLeft}d`,
            String(s.suggestedReorderQty),
            s.urgency,
          ]),
        },
        reasoning: 'Computed 14-day demand forecast + safety buffer minus current on-hand stock.',
      },
    };
  }

  // Top products / best sellers
  if (/(top|best|most|zyada|bika|popular|selling)\s*(product|item|sku|seller|kya)/i.test(q) || /sabse\s*zyada/i.test(q)) {
    const days = /(week|hafta|7)/i.test(q) ? 7 : /(year|saal|365)/i.test(q) ? 365 : 30;
    const rows = await toolTopProducts(tenantId, timezone, days);
    if (!rows.length) {
      return {
        content: `No completed/confirmed sales were found in the last ${days} days.`,
        meta: {
          tool: 'top_products',
          reasoning: `Aggregated non-cancelled order_items over the last ${days} days in timezone ${timezone}.`,
        },
      };
    }
    return {
      content: `Here are your top-selling products over the last ${days} days:`,
      meta: {
        tool: 'top_products',
        cards: [
          { label: '#1 Product', value: rows[0].name },
          { label: 'Units Sold', value: String(rows[0].units) },
          { label: 'Revenue', value: fmtMoney(rows[0].revenue, currency) },
        ],
        table: {
          columns: ['Product', 'SKU', 'Units Sold', 'Revenue'],
          rows: rows.map((r) => [r.name, r.sku, String(r.units), fmtMoney(r.revenue, currency)]),
        },
        reasoning: `Summed order_items quantity and revenue for non-cancelled/non-returned orders over the last ${days} days (${timezone}).`,
      },
    };
  }

  // Customers
  if (/(customer|buyer|client|grahak)/i.test(q)) {
    const rows = await toolCustomerSummary(tenantId);
    if (!rows.length) {
      return {
        content: 'You do not have any customers recorded yet.',
        meta: { tool: 'customer_summary', reasoning: 'Queried customers table scoped to your tenant.' },
      };
    }
    return {
      content: 'Here are your top customers by total spend (excluding cancelled/returned orders):',
      meta: {
        tool: 'customer_summary',
        table: {
          columns: ['Customer', 'Orders', 'Total Spend'],
          rows: rows.map((r) => [r.name, String(r.orders), fmtMoney(r.total_spend, currency)]),
        },
        reasoning: 'Joined customers with non-cancelled/non-returned orders scoped to your workspace.',
      },
    };
  }

  // Default: sales summary
  const summary = await toolSalesSummary(tenantId, timezone);
  return {
    content: `Here is your live sales snapshot (${timezone}): today you have ${fmtMoney(summary.sales_today, currency)} in sales, ${fmtMoney(summary.sales_week, currency)} this week, and ${fmtMoney(summary.sales_month, currency)} this month across ${summary.orders_month} orders.`,
    meta: {
      tool: 'sales_summary',
      cards: [
        { label: 'Today', value: fmtMoney(summary.sales_today, currency) },
        { label: 'This Week', value: fmtMoney(summary.sales_week, currency) },
        { label: 'This Month', value: fmtMoney(summary.sales_month, currency) },
        { label: 'Pending Orders', value: String(summary.pending_orders || 0) },
      ],
      table: {
        columns: ['Metric', 'Value'],
        rows: [
          ['Sales Today', fmtMoney(summary.sales_today, currency)],
          ['Sales This Week (Mon–Sun)', fmtMoney(summary.sales_week, currency)],
          ['Sales This Month', fmtMoney(summary.sales_month, currency)],
          ['Sales Last Month', fmtMoney(summary.sales_last_month, currency)],
          ['Orders This Month', String(summary.orders_month || 0)],
          ['Pending Orders', String(summary.pending_orders || 0)],
        ],
      },
      reasoning: `Calculated from orders table in timezone ${timezone}, excluding CANCELLED and RETURNED orders.`,
    },
  };
}

module.exports = { routeQuestion, fmtMoney };
