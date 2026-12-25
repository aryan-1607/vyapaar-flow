// Deterministic presentation blocks built from tool results (never invented by the LLM).
const { periodLabel } = require('./periods');

const n = (v) => Number(v || 0);

function fmtMoney(v, currency = 'INR') {
  const num = Number(v || 0);
  try {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return `${currency} ${num.toFixed(2)}`;
  }
}

function fmtDate(v) {
  if (!v) return '—';
  try {
    return new Date(v).toISOString().slice(0, 10);
  } catch {
    return String(v);
  }
}

const FOLLOW_UPS = {
  sales_summary: ['Compare this month with last month', 'Show my top products this month', 'What are my outstanding receivables?'],
  compare_periods: ['Show top products for this month', 'What is my gross profit this month?', 'Show my sales summary for this month'],
  explain_change: ['Show top products this month', 'Compare this month with last month', 'Show my sales summary for this month'],
  top_products: ['What is the stock of the top product?', 'Compare this month with last month', 'What should I reorder this week?'],
  top_customers: ['Show outstanding receivables', 'What are my top products this month?', 'Show low stock products'],
  find_product: ['Forecast demand for this product for 14 days', 'Show recent stock movements for this product', 'Show low stock products'],
  product_details: ['Forecast demand for this product for 14 days', 'Show recent stock movements for this product', 'Show low stock products'],
  stock_status: ['Show low stock products', 'What is my inventory valuation?', 'Show dead stock'],
  low_stock: ['What should I reorder this week?', 'Show inventory valuation', 'Show dead stock'],
  stock_movements: ['Show stock status', 'Show low stock products', 'Show dead stock'],
  inventory_valuation: ['Show dead stock', 'Show low stock products', 'What is my stock status?'],
  dead_stock: ['Show inventory valuation', 'Show low stock products', 'Show slow-moving stock for 90 days'],
  order_lookup: ['Show pending orders', 'Show outstanding receivables', 'What were my sales today?'],
  pending_orders: ['Show recent orders', 'Show outstanding receivables', 'What were my sales this month?'],
  customer_summary: ['Who are my top customers?', 'Show outstanding receivables', 'Show orders for this customer'],
  receivables: ['Show pending orders', 'Who are my top customers?', 'What were my sales this month?'],
  profit_summary: ['Compare this month with last month', 'Show top products this month', 'Show my sales summary this month'],
  product_profit: ['Which product was least profitable last month?', 'Show top products this month', 'What is my gross profit this month?'],
  forecast: ['What should I reorder this week?', 'Show low stock products', 'Show recent stock movements for this product'],
  reorder_suggestions: ['Show low stock products', 'Show dead stock', 'Show stock status'],
  anomalies: ['Show pending orders', 'Show recent stock movements', 'Show sales summary for last 30 days'],
  search_knowledge: ['Show my sales summary for this month', 'Show low stock products', 'What should I reorder this week?'],
};

function isLowestQuery(userMessage) {
  return /\b(lowest|least|worst|bottom|slowest|minimum|min|kam|sabse kam|सबसे कम)\b/i.test(String(userMessage || ''));
}

function buildPresentation(toolResults, ctx, userMessage = '') {
  const cur = ctx.currency || 'INR';
  const ok = (toolResults || []).filter((t) => t && t.result && t.result.ok);
  const primary = ok[ok.length - 1];
  if (!primary) return { cards: [], table: null, chart: null, citations: [], followUps: [] };
  const d = primary.result;
  const name = primary.name;
  const cards = [];
  let table = null;
  let chart = null;
  let citations = [];

  switch (name) {
    case 'sales_summary': {
      const m = d.metrics || {};
      cards.push(
        { label: 'Revenue', value: fmtMoney(m.revenue, cur) },
        { label: 'Orders', value: String(n(m.orders)) },
        { label: 'Avg order value', value: fmtMoney(m.avg_order_value, cur) },
        { label: 'Pending orders', value: String(n(m.pending_orders)) }
      );
      table = {
        columns: ['Metric', 'Value'],
        rows: [
          [`Revenue (${d.period?.label || ''})`, fmtMoney(m.revenue, cur)],
          ['Orders', String(n(m.orders))],
          ['Average order value', fmtMoney(m.avg_order_value, cur)],
          ['Discounts', fmtMoney(m.discount, cur)],
          ['Tax', fmtMoney(m.tax, cur)],
          ['Pending orders', String(n(m.pending_orders))],
          ['Cancelled orders', String(n(m.cancelled_orders))],
        ],
      };
      break;
    }
    case 'compare_periods': {
      const isMoney = d.metric === 'revenue' || d.metric === 'avg_order_value';
      const fmt = (v) => (isMoney ? fmtMoney(v, cur) : String(n(v)));
      cards.push(
        { label: d.periodA?.label || 'Current', value: fmt(d.periodA?.value) },
        { label: d.periodB?.label || 'Previous', value: fmt(d.periodB?.value) },
        { label: 'Change', value: `${d.delta >= 0 ? '+' : ''}${fmt(d.delta)}` },
        { label: 'Change %', value: d.pct_change === null ? '—' : `${d.pct_change >= 0 ? '+' : ''}${d.pct_change}%` }
      );
      chart = {
        type: 'bar',
        title: `${String(d.metric || '').replace(/_/g, ' ')} comparison`,
        money: isMoney,
        data: [
          { label: d.periodA?.label || 'A', value: n(d.periodA?.value) },
          { label: d.periodB?.label || 'B', value: n(d.periodB?.value) },
        ],
      };
      break;
    }
    case 'explain_change': {
      const isMoney = d.metric !== 'orders';
      const fmt = (v) => (isMoney ? fmtMoney(v, cur) : String(n(v)));
      const drivers = d.drivers || [];
      cards.push(
        { label: d.periodA?.label || 'Current', value: fmt(d.current) },
        { label: d.periodB?.label || 'Previous', value: fmt(d.previous) },
        { label: 'Change', value: `${d.delta >= 0 ? '+' : ''}${fmt(d.delta)}` },
        { label: 'Change %', value: d.pct_change === null || d.pct_change === undefined ? '—' : `${d.pct_change >= 0 ? '+' : ''}${d.pct_change}%` }
      );
      if (drivers.length) {
        chart = {
          type: 'bar',
          title: `Product drivers · ${String(d.metric || 'revenue').replace(/_/g, ' ')}`,
          money: isMoney,
          data: drivers.slice(0, 5).map((r) => ({ label: r.name, value: n(isMoney ? r.revenue_delta : r.delta) })),
        };
      }
      table = {
        columns: ['Product', 'SKU', d.periodA?.label || 'Current', d.periodB?.label || 'Previous', 'Change'],
        rows: drivers.map((r) => [
          r.name,
          r.sku,
          fmt(r.current),
          fmt(r.previous),
          `${r.delta >= 0 ? '+' : ''}${fmt(r.delta)}`,
        ]),
      };
      break;
    }
    case 'product_profit': {
      const rows = d.rows || [];
      const lowest = d.sort === 'lowest' || isLowestQuery(userMessage);
      if (rows.length) {
        cards.push(
          { label: lowest ? 'Least profitable' : 'Most profitable', value: rows[0].name },
          { label: 'Gross profit', value: fmtMoney(rows[0].gross_profit, cur) },
          { label: 'Margin', value: `${n(rows[0].margin_pct)}%` }
        );
        chart = {
          type: 'bar',
          title: `${lowest ? 'Least profitable products' : 'Most profitable products'} · ${d.period?.label || ''}`,
          money: true,
          data: rows.slice(0, 5).map((r) => ({ label: r.name, value: n(r.gross_profit) })),
        };
      }
      table = {
        columns: ['#', 'Product', 'SKU', 'Units', 'Revenue', 'Profit', 'Margin %'],
        rows: rows.map((r) => [
          String(r.rank),
          r.name,
          r.sku,
          String(n(r.units)),
          fmtMoney(r.revenue, cur),
          fmtMoney(r.gross_profit, cur),
          `${n(r.margin_pct)}%`,
        ]),
      };
      break;
    }
    case 'top_products': {
      const rawRows = d.rows || [];
      const lowest = isLowestQuery(userMessage);
      const rows = lowest
        ? [...rawRows].sort((a, b) => n(a.units) - n(b.units) || n(a.revenue) - n(b.revenue))
        : rawRows;
      if (rows.length) {
        cards.push(
          { label: lowest ? 'Lowest product' : '#1 Product', value: rows[0].name },
          { label: 'Units sold', value: String(n(rows[0].units)) },
          { label: 'Revenue', value: fmtMoney(rows[0].revenue, cur) }
        );
        chart = {
          type: 'bar',
          title: `${lowest ? 'Lowest selling products' : 'Top products'} · ${d.period?.label || ''}`,
          money: true,
          data: rows.slice(0, 5).map((r) => ({ label: r.name, value: n(r.revenue) })),
        };
      }
      table = {
        columns: ['#', 'Product', 'SKU', 'Units', 'Revenue'],
        rows: rows.map((r, i) => [String(lowest ? i + 1 : r.rank), r.name, r.sku, String(n(r.units)), fmtMoney(r.revenue, cur)]),
      };
      break;
    }
    case 'top_customers': {
      const rows = d.rows || [];
      if (rows.length) {
        const totalRev = rows.reduce((a, r) => a + n(r.revenue), 0);
        cards.push(
          { label: '#1 Customer', value: rows[0].name },
          { label: 'Their orders', value: String(n(rows[0].orders)) },
          { label: 'Their revenue', value: fmtMoney(rows[0].revenue, cur) },
          { label: 'Top ' + rows.length + ' revenue', value: fmtMoney(totalRev, cur) }
        );
        chart = {
          type: 'bar',
          title: `Top customers · ${d.period?.label || ''}`,
          money: true,
          data: rows.slice(0, 5).map((r) => ({ label: r.name, value: n(r.revenue) })),
        };
      }
      table = {
        columns: ['#', 'Customer', 'Orders', 'Revenue'],
        rows: rows.map((r) => [String(r.rank), r.name, String(n(r.orders)), fmtMoney(r.revenue, cur)]),
      };
      break;
    }
    case 'find_product': {
      const rows = d.rows || [];
      if (rows.length) {
        cards.push(
          { label: 'Matches', value: String(rows.length) },
          { label: 'Low stock', value: String(rows.filter((r) => r.lowStock).length) },
          { label: 'Units on hand', value: String(rows.reduce((a, r) => a + n(r.onHand), 0)) }
        );
      }
      table = {
        columns: ['Product', 'SKU', 'On Hand', 'Reorder Level', 'Sell Price'],
        rows: rows.map((r) => [r.name, r.sku, `${n(r.onHand)} ${r.unit}`, String(n(r.reorderLevel)), fmtMoney(r.sellPrice, cur)]),
      };
      break;
    }
    case 'product_details': {
      const p = d.product || {};
      cards.push(
        { label: 'On hand', value: `${n(p.onHand)} ${p.unit || ''}`.trim() },
        { label: 'Reorder level', value: String(n(p.reorderLevel)) },
        { label: 'Sell price', value: fmtMoney(p.sellPrice, cur) },
        { label: '30d units sold', value: String(n(d.sales_30d?.units)) }
      );
      table = {
        columns: ['Field', 'Value'],
        rows: [
          ['Product', `${p.name} (${p.sku})`],
          ['Status', p.status || '—'],
          ['Cost price', fmtMoney(p.costPrice, cur)],
          ['Stock value (cost)', fmtMoney(p.stock_value_cost, cur)],
          ['30d revenue', fmtMoney(d.sales_30d?.revenue, cur)],
          ['Last sale', fmtDate(d.last_sale_at)],
        ],
      };
      break;
    }
    case 'stock_status': {
      const t = d.totals || {};
      cards.push(
        { label: 'Active products', value: String(n(t.active_products)) },
        { label: 'Units on hand', value: String(n(t.units_on_hand)) },
        { label: 'Stock value (cost)', value: fmtMoney(t.stock_value_cost, cur) },
        { label: 'Low stock', value: String(n(t.low_stock_count)) }
      );
      table = {
        columns: ['Metric', 'Value'],
        rows: [
          ['Active products', String(n(t.active_products))],
          ['Units on hand', String(n(t.units_on_hand))],
          ['Stock value (cost)', fmtMoney(t.stock_value_cost, cur)],
          ['Retail value', fmtMoney(t.retail_value, cur)],
          ['Low stock items', String(n(t.low_stock_count))],
          ['Out of stock items', String(n(t.out_of_stock_count))],
        ],
      };
      break;
    }
    case 'low_stock': {
      const rows = d.rows || [];
      cards.push(
        { label: 'Low stock items', value: String(n(d.total_low_stock)) },
        { label: 'Out of stock', value: String(n(d.out_of_stock)) },
        { label: 'Shown', value: String(rows.length) }
      );
      table = {
        columns: ['Product', 'SKU', 'On Hand', 'Reorder Level', 'Shortfall'],
        rows: rows.map((r) => [r.name, r.sku, `${n(r.onHand)} ${r.unit || ''}`.trim(), String(n(r.reorderLevel)), String(n(r.gap))]),
      };
      break;
    }
    case 'stock_movements': {
      const rows = d.rows || [];
      cards.push({ label: 'Movements shown', value: String(rows.length) }, { label: 'Window', value: `${n(d.days)} days` });
      table = {
        columns: ['Date', 'Product', 'Type', 'Qty', 'After', 'Note'],
        rows: rows.map((r) => [fmtDate(r.date), r.product, r.type, String(n(r.quantity)), String(n(r.after)), r.note || '—']),
      };
      break;
    }
    case 'inventory_valuation': {
      const t = d.totals || {};
      cards.push(
        { label: 'Stock value (cost)', value: fmtMoney(t.stock_value_cost, cur) },
        { label: 'Retail value', value: fmtMoney(t.retail_value, cur) },
        { label: 'Units on hand', value: String(n(t.units_on_hand)) },
        { label: 'Active products', value: String(n(t.active_products)) }
      );
      table = {
        columns: ['Product', 'SKU', 'On Hand', 'Value (cost)'],
        rows: (d.top_items || []).map((r) => [r.name, r.sku, String(n(r.onHand)), fmtMoney(r.stock_value_cost, cur)]),
      };
      break;
    }
    case 'dead_stock': {
      const rows = d.rows || [];
      cards.push(
        { label: 'Dead stock items', value: String(n(d.total_dead)) },
        { label: 'Window', value: `${n(d.days)} days` },
        { label: 'Value shown', value: fmtMoney(rows.reduce((a, r) => a + n(r.stock_value_cost), 0), cur) }
      );
      table = {
        columns: ['Product', 'SKU', 'On Hand', 'Value (cost)', 'Last Sold'],
        rows: rows.map((r) => [
          r.name,
          r.sku,
          `${n(r.onHand)} ${r.unit || ''}`.trim(),
          fmtMoney(r.stock_value_cost, cur),
          r.last_sold_at ? `${fmtDate(r.last_sold_at)} (${n(r.days_since_last_sale)}d ago)` : 'Never',
        ]),
      };
      break;
    }
    case 'order_lookup': {
      if (d.order) {
        const o = d.order;
        cards.push(
          { label: 'Order', value: o.order_no },
          { label: 'Status', value: o.status },
          { label: 'Payment', value: o.payment_status },
          { label: 'Total', value: fmtMoney(o.total, cur) }
        );
        table = {
          columns: ['Item', 'Qty', 'Unit Price', 'Line Total'],
          rows: (o.items || []).map((it) => [it.name, String(n(it.qty)), fmtMoney(it.unit_price, cur), fmtMoney(it.line_total, cur)]),
        };
      } else {
        const rows = d.orders || [];
        cards.push({ label: 'Orders found', value: String(rows.length) });
        table = {
          columns: ['Order No', 'Customer', 'Status', 'Total', 'Date'],
          rows: rows.map((o) => [o.order_no, o.customer || 'Walk-in', o.status, fmtMoney(o.total, cur), fmtDate(o.created_at)]),
        };
      }
      break;
    }
    case 'pending_orders': {
      const rows = d.rows || [];
      cards.push(
        { label: 'Pending orders', value: String(n(d.total_pending)) },
        { label: 'Pending value', value: fmtMoney(d.total_value, cur) },
        { label: 'Oldest age', value: rows.length ? `${n(rows[0].age_days)}d` : '—' }
      );
      table = {
        columns: ['Order No', 'Customer', 'Status', 'Total', 'Age'],
        rows: rows.map((o) => [o.order_no, o.customer || 'Walk-in', o.status, fmtMoney(o.total, cur), `${n(o.age_days)}d`]),
      };
      break;
    }
    case 'customer_summary': {
      const rows = d.customers || [];
      cards.push({ label: 'Customers matched', value: String(n(d.total_customers)) });
      if (rows.length) cards.push({ label: 'Top customer', value: rows[0].name }, { label: 'Lifetime spend', value: fmtMoney(rows[0].total_spend, cur) });
      table = {
        columns: ['Customer', 'Orders', 'Total Spend', 'Outstanding', 'Last Order'],
        rows: rows.map((c) => [c.name, String(n(c.orders)), fmtMoney(c.total_spend, cur), fmtMoney(c.outstanding, cur), fmtDate(c.last_order_at)]),
      };
      break;
    }
    case 'receivables': {
      const t = d.totals || {};
      cards.push(
        { label: 'Outstanding total', value: fmtMoney(t.outstanding_total, cur) },
        { label: 'Unpaid orders', value: String(n(t.unpaid_orders)) },
        { label: 'Partial orders', value: String(n(t.partial_orders)) }
      );
      table = {
        columns: ['Customer', 'Orders', 'Outstanding', 'Oldest Order'],
        rows: (d.rows || []).map((r) => [r.customer, String(n(r.orders)), fmtMoney(r.outstanding, cur), fmtDate(r.oldest_order_at)]),
      };
      break;
    }
    case 'profit_summary': {
      cards.push(
        { label: 'Net revenue', value: fmtMoney(d.revenue_net, cur) },
        { label: 'COGS', value: fmtMoney(d.cogs, cur) },
        { label: 'Gross profit', value: fmtMoney(d.gross_profit, cur) },
        { label: 'Margin', value: `${n(d.margin_pct)}%` }
      );
      table = {
        columns: ['Metric', 'Value'],
        rows: [
          ['Item revenue (pre-tax)', fmtMoney(d.item_revenue, cur)],
          ['Discounts', fmtMoney(d.discounts, cur)],
          ['Net revenue', fmtMoney(d.revenue_net, cur)],
          ['COGS', fmtMoney(d.cogs, cur)],
          ['Gross profit', fmtMoney(d.gross_profit, cur)],
          ['Gross margin', `${n(d.margin_pct)}%`],
        ],
      };
      break;
    }
    case 'forecast': {
      const m = d.metrics || {};
      const p = d.product || {};
      cards.push(
        { label: `Forecast demand (${n(d.horizon)}d)`, value: `${n(m.forecast_demand)} ${p.unit || ''}`.trim() },
        { label: 'Avg daily demand', value: String(n(m.avg_daily_demand)) },
        { label: 'Days of stock left', value: m.days_of_stock_left === null || m.days_of_stock_left === undefined ? '—' : `${n(m.days_of_stock_left)}d` },
        { label: 'Suggested reorder', value: `${n(m.suggested_reorder_qty)} ${p.unit || ''}`.trim() }
      );
      table = {
        columns: ['Metric', 'Value'],
        rows: [
          ['Product', `${p.name} (${p.sku})`],
          ['On hand', `${n(p.onHand)} ${p.unit || ''}`.trim()],
          ['Model', d.model || '—'],
          ['Forecast demand', `${n(m.forecast_demand)} ${p.unit || ''}`.trim()],
          ['Days of stock left', m.days_of_stock_left === null || m.days_of_stock_left === undefined ? '—' : String(n(m.days_of_stock_left))],
          ['Suggested reorder qty', String(n(m.suggested_reorder_qty))],
          ['Backtest MAE / MAPE', `${m.mae === null || m.mae === undefined ? '—' : m.mae} / ${m.mape === null || m.mape === undefined ? '—' : `${m.mape}%`}`],
          ['Backtest WAPE / sMAPE / MASE', `${m.wape === null || m.wape === undefined ? '—' : `${m.wape}%`} / ${m.smape === null || m.smape === undefined ? '—' : `${m.smape}%`} / ${m.mase === null || m.mase === undefined ? '—' : m.mase}`],
          ['Safety stock', m.safety_stock === undefined ? '—' : `${n(m.safety_stock)} ${p.unit || ''}`.trim()],
          ['Interval', '80% and 95% bands widen with horizon'],
        ],
      };
      break;
    }
    case 'reorder_suggestions': {
      const rows = d.rows || [];
      cards.push(
        { label: 'High urgency', value: String(n(d.high_urgency)) },
        { label: 'Total suggestions', value: String(n(d.total_suggestions)) },
        { label: 'Est. cost (shown)', value: fmtMoney(rows.reduce((a, r) => a + n(r.estimated_cost), 0), cur) }
      );
      table = {
        columns: ['Product', 'Stock', 'Days Left', 'Suggested Qty', 'Urgency', 'Est. Cost'],
        rows: rows.map((s) => [
          s.name,
          `${n(s.onHand)} ${s.unit || ''}`.trim(),
          s.days_of_stock_left === null || s.days_of_stock_left === undefined ? '—' : `${n(s.days_of_stock_left)}d`,
          `${n(s.suggested_reorder_qty)} ${s.unit || ''}`.trim(),
          s.urgency,
          fmtMoney(s.estimated_cost, cur),
        ]),
      };
      break;
    }
    case 'anomalies': {
      const lo = d.large_orders || [];
      const sd = d.stock_drops || [];
      cards.push({ label: 'Large orders', value: String(lo.length) }, { label: 'Large stock drops', value: String(sd.length) });
      table = {
        columns: ['Type', 'Detail', 'Value', 'Date'],
        rows: [
          ...lo.map((o) => ['Large order', o.order_no, fmtMoney(o.total, cur), fmtDate(o.created_at)]),
          ...sd.map((s) => ['Stock drop', `${s.product} (${s.type})`, String(n(s.quantity)), fmtDate(s.created_at)]),
        ],
      };
      break;
    }
    case 'search_knowledge': {
      citations = (d.results || []).map((r) => ({ title: r.title, type: r.source_type, snippet: r.snippet }));
      break;
    }
    default:
      break;
  }

  return {
    cards: cards.slice(0, 4),
    table: table && table.rows && table.rows.length ? table : null,
    chart,
    citations,
    followUps: FOLLOW_UPS[name] || [],
  };
}

function buildReasoning(toolResults, ctx) {
  const ok = (toolResults || []).filter((t) => t?.result?.ok);
  if (!ok.length) return null;
  const names = ok.map((t) => t.name).join(' → ');
  return `Computed from your workspace data via ${names} (tenant-scoped) using ${ctx.currency} and timezone ${ctx.timezone}.`;
}

module.exports = { buildPresentation, buildReasoning, fmtMoney, FOLLOW_UPS };
