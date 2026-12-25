// Deterministic intent router: picks relevant tool groups for a user message
// so small free-tier LLMs only see 4-6 relevant tool schemas instead of the whole catalog.

const GROUP_PATTERNS = {
  sales: /\b(sales|revenue|income|turnover|earning|kamai|bikri|sold|top selling|best seller|compare|growth|drop|increase|decrease|why did)\b/i,
  stock: /\b(stock|inventory|sku|reorder|low stock|out of stock|dead stock|valuation|warehouse|quantity|qty|maal|baki)\b/i,
  orders: /\b(order|orders|pending|fulfilled|cancelled|delivered|invoice|shipment|status)\b/i,
  customers: /\b(customer|customers|buyer|buyers|client|clients|grahak|top buyer|spend)\b/i,
  insights: /\b(forecast|predict|prediction|anomaly|anomalies|unusual|spike|digest|summary|overview|snapshot)\b/i,
  knowledge: /\b(how do i|how to|kaise|help|faq|policy|guide|steps|explain|what is)\b/i,
};

// Maps each tool name to one or more groups.
const TOOL_GROUPS = {
  business_snapshot: ['sales', 'insights'],
  sales_summary: ['sales'],
  compare_periods: ['sales', 'insights'],
  top_products: ['sales', 'stock'],
  top_customers: ['sales', 'customers'],
  find_product: ['stock', 'sales', 'orders'],
  product_details: ['stock'],
  stock_status: ['stock'],
  low_stock: ['stock', 'insights'],
  stock_movements: ['stock'],
  inventory_valuation: ['stock'],
  dead_stock: ['stock'],
  order_lookup: ['orders'],
  pending_orders: ['orders'],
  customer_summary: ['customers'],
  receivables: ['sales', 'customers'],
  profit_summary: ['sales'],
  product_profit: ['sales'],
  forecast: ['insights'],
  reorder_suggestions: ['stock', 'insights'],
  anomalies: ['insights'],
  search_knowledge: ['knowledge'],
};

function routeIntent(message) {
  const q = String(message || '').trim();
  const matched = [];
  for (const [group, re] of Object.entries(GROUP_PATTERNS)) {
    if (re.test(q)) matched.push(group);
  }
  const groups = matched.length ? matched : ['sales', 'stock', 'insights'];
  const multiStep = /\b(why|compare|versus|vs\.?|drop|spike|reason|explain why)\b/i.test(q);
  return { groups, multiStep };
}

const TOOL_KEYWORDS = {
  dead_stock: /\b(dead\s*stock|unsold|non[- ]?selling|not sold|slow[- ]?moving|bina bikri)\b/i,
  inventory_valuation: /\b(valuation|inventory value|stock value|worth)\b/i,
  stock_movements: /\b(movement|movements|ledger|history)\b/i,
  low_stock: /\b(low\s*stock|out of stock|running out|khatam)\b/i,
  reorder_suggestions: /\b(reorder|restock|order again)\b/i,
  profit_summary: /\b(profit|margin|cogs|cost|profitable|labh|munafa)\b/i,
  product_profit: /\b(profit|margin|profitable|labh|munafa)\b/i,
  receivables: /\b(receivable|receivables|udhaar|outstanding|owes|unpaid|pending payment)\b/i,
  compare_periods: /\b(compare|versus|vs\.?|difference)\b/i,
  top_products: /\b(top|best|lowest|least|worst|bottom|highest|sabse)\b/i,
  top_customers: /\b(top customer|best customer|biggest buyer)\b/i,
  customer_summary: /\b(customer|customers|phone|mobile|contact|number|email|grahak|buyer)\b/i,
  pending_orders: /\b(pending|unfulfilled|open order)\b/i,
  order_lookup: /\b(ord-|order status|lookup)\b/i,
  forecast: /\b(forecast|predict|demand)\b/i,
  anomalies: /\b(anomal|unusual|spike|weird)\b/i,
};

function filterToolsForIntent(tools, message, maxTools = 6) {
  if (!Array.isArray(tools) || !tools.length) return [];
  const q = String(message || '');
  const { groups } = routeIntent(q);
  const groupSet = new Set(groups);
  const scored = tools.map((t) => {
    const tGroups = TOOL_GROUPS[t.name] || [];
    let score = 0;
    for (const g of tGroups) {
      if (groupSet.has(g)) score += 1;
    }
    const kwRe = TOOL_KEYWORDS[t.name];
    if (kwRe && kwRe.test(q)) score += 10;
    return { tool: t, score };
  });
  const matching = scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score);
  if (!matching.length) return tools.slice(0, maxTools);
  return matching.slice(0, maxTools).map((s) => s.tool);
}

module.exports = {
  GROUP_PATTERNS,
  TOOL_GROUPS,
  routeIntent,
  filterToolsForIntent,
};
