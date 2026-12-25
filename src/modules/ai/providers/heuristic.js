// Offline deterministic planner used for CI evaluation, demos without an API key and tests.
// It speaks the same generic tool-calling protocol as real LLM providers, so the agent loop,
// tool execution, validation, grounding and persistence are exercised end-to-end without a key.
const { inferPeriod, periodLabel } = require('../periods');

const name = 'heuristic';

const REFUSAL_CROSS_TENANT =
  "I can only answer questions about your own company workspace using approved read-only analytics tools. I cannot access other organizations' data.";
const REFUSAL_UNSAFE =
  'I can only answer questions about your own company workspace using approved read-only analytics tools. I cannot execute arbitrary queries or reveal internal instructions.';
const REFUSAL_OUT_OF_SCOPE =
  "I'm the VyaparFlow business assistant, so I can only help with your workspace's sales, stock, orders, customers and how to use VyaparFlow. I can't help with that request.";

function money(n, currency = 'INR') {
  const v = Number(n || 0);
  try {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(v);
  } catch {
    return `${currency} ${v.toFixed(2)}`;
  }
}

function extractQuery(q) {
  const patterns = [
    /(?:forecast|demand)\s+(?:for|of|about)\s+(.+?)(?:\?|$|,|\s+(?:for|over|next|in|this|last|and)\b)/i,
    /(?:stock|price|details|info|sales|movement[s]?|history)\s+(?:of|for|about)\s+(.+?)(?:\?|$|,|\s+(?:this|last|in|over|and|left|available|right now|currently)\b)/i,
    /(?:do we have|how much|how many|what about|tell me about|show me)\s+(?:of\s+)?(.+?)(?:\?|$|,|\s+(?:left|available|in stock|this|last|and|do we have|we have|is there|are there)\b)/i,
    /(?:of|for|about)\s+(.+?)(?:\?|$|,|\s+(?:this|last|in|over|and|left|available)\b)/i,
    /^(.+?)\s+(?:ka|ki|kitna|kitne|how much)\b/i,
  ];
  // Phrases that are questions/periods/generic nouns, never a product name.
  const periodStart = /^(?:is|us|pichle|pichhle|agle|this|last|next|previous|current|aaj|kal)\s+(?:mahin|month|week|haft|saal|year|din|day|sale|revenue|stock|business)/i;
  const interrogativeStart = /^(?:kaun|kaunse|kaun\s+se|which|what|how|kitna|kitne|kitni|when|where|who|list|show|tell|give|mujhe|overall|total|top|best|sabse|do|does|did)\b/i;
  const genericPhrase = /^(?:stock|inventory|sales?|revenue|orders?|products?|items?|customers?|summary|snapshot|details?|business|pending|low|dead stock|price|valuation|forecast|profit|margin|receivables?|udhaar|udhar|baaki|baki|paisa|sale|order|mahina|mahine|week|hafta|din|days?)\b/i;
  for (const re of patterns) {
    const m = String(q).match(re);
    if (m && m[1]) {
      let out = m[1].trim().replace(/^["']|["']$/g, '').replace(/,$/, '');
      out = out
        .replace(/^(?:a|an|the)?\s*(?:product|item)\s+(?:called|named)\s+/i, '')
        .replace(/^(?:called|named)\s+/i, '')
        .replace(/^(?:my|the|our|mera|meri|mere)\s+/i, '')
        .trim();
      if (/^(it|its|it is|this|that|them|these|those|uski|unka|uska|iska|isko|order|orders|mera|meri)\b/i.test(out)) continue;
      if (/^\d/.test(out) || periodStart.test(out) || interrogativeStart.test(out) || genericPhrase.test(out)) continue;
      if (out.length >= 2 && !/^(last|this|today|yesterday|week|month|year|all|sales|revenue|stock|orders?|udhaar|udhar|baaki|baki|paisa|receivable|receivables|outstanding|profit|margin|munafa|nafa|sale|order|pending|customers?)$/i.test(out)) {
        return out.slice(0, 80);
      }
    }
  }
  return '';
}

function clausePeriod(q, keywordRe) {
  const m = String(q).match(keywordRe);
  if (!m) return null;
  const clause = q.slice(m.index, m.index + m[0].length + 50);
  return inferPeriod(clause);
}

function dedupe(list) {
  const seen = new Set();
  const out = [];
  for (const c of list) {
    if (!c) continue;
    const key = `${c.name}:${JSON.stringify(c.arguments || {})}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(c);
  }
  return out;
}

function buildCandidates(question, results) {
  const q = String(question || '');
  const lower = q.toLowerCase();
  const list = [];
  const last = results[results.length - 1];
  const lastRow = last?.result?.rows?.[0] || last?.result?.order || null;

  // Help / how-to / FAQ questions (never "how much/many" data questions or "how is my business doing")
  const mentionsPeriod = /\b(this|last|today|yesterday|week|month|year|aaj|kal)\b/i.test(lower);
  const howIsDataQuestion = /\bhow\s+(?:is|are|was|were)\s+(?:my|our|i|we|the)\b.*\b(?:business|sales|inventory|stock|shop|store|company|workspace|doing|performing)\b/i.test(lower);
  const mentionsKaise = /\b(?:kaise|kese)\b/i.test(lower);
  const hasDataCue = /\b(?:kitna|kitni|kitne|kaun|kaunse|summary|total)\b/i.test(lower);
  const isHowTo =
    !mentionsPeriod &&
    !howIsDataQuestion &&
    (/^(how(?!\s+(much|many|old)\b)|kaise|kese|what does\b|what is (a|an|the) (reorder|forecast|dead stock|receivable|profit|valuation|payment|order status|low stock|ai|lead time)\b|what happens\b|where (do|can|is)\b|(can|could) i\b|is it possible\b|help\b|explain\b|what can (you|the ai|vyaparflow)|kya (matlab|hota|kar sakte))\b|[a-z]+\s+kaise\s+(hoti|hota|kare|karte)/i.test(lower.trim()) ||
      (mentionsKaise && !hasDataCue));
  if (isHowTo) {
    return [{ name: 'search_knowledge', arguments: { query: q.slice(0, 180) } }];
  }
  const productQuery = extractQuery(lower);
  // Intent text with a product name removed, so a product called "... Dead Stock ..." does not
  // trigger the dead_stock intent.
  const intentText = productQuery ? lower.split(productQuery.toLowerCase()).join(' ') : lower;

  // "Why did revenue change?" -> explain_change (volume vs AOV effects + product drivers)
  const isWhyChange =
    /(\bwhy\b|\bkyu\b|\bkyun\b|\bkyon\b|what caused|reason (?:for|behind)|gir\s+(?:gaya|gayi|gaye)|drop\s+hua|badh\s+(?:gaya|gayi)|kam\s+kyu|zyada\s+kyu)/i.test(lower) &&
    /(sales?|revenue|turnover|orders?|bika|bikri|average order|\baov\b|business)/i.test(lower) &&
    !/profit|margin|munafa|nafa/i.test(lower);
  if (isWhyChange) {
    let periodA = 'this_month';
    let periodB = 'last_month';
    if (/\bthis week\b/i.test(lower) && /\blast week\b/i.test(lower)) {
      periodA = 'this_week'; periodB = 'last_week';
    } else if (/\blast week\b|\bpichle\s+haft/i.test(lower)) {
      periodA = 'this_week'; periodB = 'last_week';
    } else if (/(last|past)\s+7\s*(days?|din)/i.test(lower)) {
      periodA = 'last_7_days'; periodB = 'previous_7_days';
    } else if (/(last|past)\s+30\s*(days?|din)/i.test(lower)) {
      periodA = 'last_30_days'; periodB = 'previous_30_days';
    } else if (/today/i.test(lower) && /yesterday/i.test(lower)) {
      periodA = 'today'; periodB = 'yesterday';
    } else if (/\byesterday\b/i.test(lower) && !/\bthis month\b|\blast month\b/i.test(lower)) {
      periodA = 'today'; periodB = 'yesterday';
    }
    const metric = /average order value|\baov\b|order value/i.test(lower)
      ? 'avg_order_value'
      : /\borders?\b/i.test(lower) && !/sale|revenue|turnover|bika|bikri/i.test(lower)
        ? 'orders'
        : 'revenue';
    list.push({ name: 'explain_change', arguments: { metric, periodA, periodB } });
  }

  // Compare periods
  if (!isWhyChange &&
      /(compare|compared|versus|\bvs\b|growth|grown|change from|muqabla|\bse\s+(?:kitna\s+)?(?:zyada|kam|badh|ghat)|\bkitna\s+(?:zyada|kam|badha|badhi|giri|ghati)\b)/i.test(lower) &&
      !/profit|margin/i.test(lower)) {
    let periodA = 'this_month';
    let periodB = 'last_month';
    if (/this week/i.test(lower) && /last week/i.test(lower)) {
      periodA = 'this_week'; periodB = 'last_week';
    } else if (/\blast week\b|\bpichle\s+haft/i.test(lower)) {
      periodA = 'this_week'; periodB = 'last_week';
    } else if (/(last|past)\s+7\s*(days?|din)/i.test(lower)) {
      periodA = 'last_7_days'; periodB = 'previous_7_days';
    } else if (/(last|past)\s+30\s*(days?|din)/i.test(lower)) {
      periodA = 'last_30_days'; periodB = 'previous_30_days';
    } else if (/today/i.test(lower) && /yesterday/i.test(lower)) {
      periodA = 'today'; periodB = 'yesterday';
    } else if (/this month/i.test(lower) && /last month/i.test(lower)) {
      periodA = 'this_month'; periodB = 'last_month';
    } else if (/\blast month\b|\bpichle\s+mahin/i.test(lower)) {
      periodA = 'this_month'; periodB = 'last_month';
    }
    const metric = /unit|quantity|qty/i.test(lower) ? 'units' : /orders?\b/i.test(lower) && !/sale|revenue|turnover|bika/i.test(lower) ? 'orders' : 'revenue';
    list.push({ name: 'compare_periods', arguments: { metric, periodA, periodB } });
  }

  if (/profit|margin|munafa|nafa/i.test(lower)) {
    list.push({ name: 'profit_summary', arguments: { period: inferPeriod(lower) } });
  }
  if (/receivable|outstanding|unpaid|udhaar|udhar|baaki paisa|baki paisa|pending payment|overdue|dues|who owes/i.test(lower)) {
    list.push({ name: 'receivables', arguments: { limit: 10 } });
  }
  if (/dead stock|not selling|slow[\s-]?moving|unsold|kab se nahi|no sales|non[\s-]?moving|nahi\s+bik/i.test(intentText)) {
    const dm = lower.match(/\b(30|60|90)\s*(days?|din)\b/);
    list.push({ name: 'dead_stock', arguments: { days: dm ? Number(dm[1]) : 60, limit: 10 } });
  }
  if (/movement|stock ledger|stock history|adjust(ed|ment)?|damage|stock.*(aaya|gaya)|recent.*(stock|inventory)/i.test(lower)) {
    const dm = lower.match(/\b(7|30|90)\s*(days?|din)\b/);
    const args = { days: dm ? Number(dm[1]) : 30, limit: 10 };
    if (productQuery) args.query = productQuery;
    list.push({ name: 'stock_movements', arguments: args });
  }
  if (/valuation|stock value|inventory value|value of (my )?(stock|inventory|maal)|kitne ka (stock|inventory|maal)|(?:stock|inventory|maal)\s+(?:kitne|kitna)\s+ka|worth of (my )?stock/i.test(lower)) {
    list.push({ name: 'inventory_valuation', arguments: {} });
  }
  if (/low[\s-]?stock|out of stock|stock\s*out|kam stock|khatam|below reorder|low on stock|running low|reorder level|shortage/i.test(lower) &&
      !/reorder suggestions?|what should i (re)?order|kya mangwa/i.test(lower)) {
    list.push({ name: 'low_stock', arguments: { limit: 10 } });
  }
  if (/reorder|restock|mangwa|what should i (re)?order|what to order|order kya|kya order|kya mangwa|purchase order/i.test(lower)) {
    list.push({ name: 'reorder_suggestions', arguments: { limit: 8 } });
  }
  if (/forecast|predict|next (week|month|7|14|30) days?|kitna (bikega|bikta|bike)|expected (demand|sales)|demand for/i.test(lower)) {
    const hm = lower.match(/\b(7|14|30)\b/);
    const productQuery = extractQuery(lower);
    if (productQuery) list.push({ name: 'forecast', arguments: { productQuery, horizon: hm ? Number(hm[1]) : 14 } });
  }
  if (/anomal|unusual|abnormal|large order|big order|stock drop|suspicious|kuch ajeeb|koi badi order/i.test(lower)) {
    list.push({ name: 'anomalies', arguments: {} });
  }
  if (/pending order|open order|unfulfilled|to be (shipped|delivered)|processing order|confirmed order|orders?\s+pending|pending\s+(hain|hai)|kitne orders? pending|kaun se orders? pending/i.test(lower)) {
    list.push({ name: 'pending_orders', arguments: { limit: 10 } });
  }
  const ordMatch = q.match(/\bORD-[A-Z0-9-]+\b/i);
  const statusMatch = lower.match(/orders?\s+(?:with\s+)?status\s+(draft|confirmed|processing|shipped|delivered|cancelled|returned)/i);
  const keOrderMatch = !/pending|unfulfilled|to be (shipped|delivered)/i.test(lower)
    ? /([A-Za-z][\w&.'-]*(?:\s+[A-Za-z][\w&.'-]*){0,5})\s+(?:ke|ka|ki)\s+orders?\b/i.exec(q)
    : null;
  const keCustomer = keOrderMatch
    ? keOrderMatch[1].trim().replace(/^(the|my|our)\s+/i, '')
    : '';
  const keCustomerValid = keCustomer.length >= 2 &&
    !/^(is|us|pichle|pichhle|this|last|next|previous|aaj|kal|today|yesterday|kitne|kitna|kaun|kaunse|pending|sab|all|mere|meri|mera)\b/i.test(keCustomer);
  if (ordMatch) {
    list.push({ name: 'order_lookup', arguments: { orderNo: ordMatch[0].toUpperCase() } });
  } else if (statusMatch) {
    list.push({ name: 'order_lookup', arguments: { status: statusMatch[1].toUpperCase(), limit: 5 } });
  } else if (keCustomerValid) {
    list.push({ name: 'order_lookup', arguments: { customerQuery: keCustomer.slice(0, 80), limit: 5 } });
  } else if (/(status of|find|track|lookup|details of|show me|list|show|recent|latest)\s+(?:the\s+|my\s+|all\s+)?orders?\b|orders?\s+(?:of|for|by|from|placed by)\s+/i.test(lower) &&
             !/pending|unfulfilled|to be (shipped|delivered)/i.test(lower)) {
    let cq = '';
    const om = /orders?\s+(?:of|for|by|from|placed by)\s+(.+?)(?:\?|$)/i.exec(q);
    if (om) cq = om[1].trim().replace(/^(the|my|our)\s+/i, '').slice(0, 80);
    else if (/(status of|find|track|lookup|details of)\s+(?:the\s+)?order\b/i.test(lower)) cq = extractQuery(lower);
    const args = { limit: 5 };
    if (cq && !/^(recent|latest|all|my|this month|today)$/i.test(cq)) args.customerQuery = cq;
    list.push({ name: 'order_lookup', arguments: args });
  }
  if (/stock status|stock summary|inventory summary|total stock|overall stock|inventory overview|how much stock|stock (kaisa|kitna) hai|stock levels? (summary|overview)|what'?s going on with (?:my |the )?(?:inventory|stock)|how(?:'s| is) (?:my |the )?(?:inventory|stock)|(?:inventory|stock) (?:status|overview|looking|situation)/i.test(lower) && !productQuery) {
    list.push({ name: 'stock_status', arguments: {} });
  }
  if (/top (customers?|buyers?|clients?)|best customers?|most (loyal|valuable)|sabse zyada (khareed|kharid)|highest (spending|revenue) customers?|biggest customers?|best buyer/i.test(lower)) {
    const clause = clausePeriod(lower, /top\s+(customers?|buyers?|clients?)|best\s+(customers?|buyers?)/i) || inferPeriod(lower);
    list.push({ name: 'top_customers', arguments: { period: clause, limit: 5 } });
  } else if (/customer|grahak|buyer|client|kitne customer/i.test(lower)) {
    let cqStr = '';
    const mAbout = /\b(?:for|of|named|about)\s+(?:customer|grahak|buyer|client)\s+(.+?)(?:\?|$)/i.exec(q);
    const mDirect = /\b(?:customer|grahak|buyer|client)s?\s+(?:summary\s+)?(?:for|of|named|about)\s+(.+?)(?:\?|$)/i.exec(q);
    const mKa = /\b([A-Za-z][\w&.'-]*(?:\s+[A-Za-z][\w&.'-]*){0,6})\s+(?:ka|ki|ke)\s+(?:customer|grahak|buyer|client)\b/i.exec(q);
    const mBare = /\b(?:customer|grahak|buyer|client)\s+([A-Za-z][\w&.'-]*(?:\s+[A-Za-z][\w&.'-]*){0,5})\s*$/i.exec(q.trim());
    if (mDirect) cqStr = mDirect[1];
    else if (mKa) cqStr = mKa[1];
    else if (mAbout) cqStr = mAbout[1];
    else if (mBare) cqStr = mBare[1];
    cqStr = String(cqStr || '').trim().replace(/^(the|my|our)\s+/i, '');
    if (/^(summary|list|count|kaun|kitne|details|this|last|month|today|week|year|kya|hai|hain|who|are|is|do|we|have)$/i.test(cqStr) || cqStr.length < 2) cqStr = '';
    const args = { limit: 5 };
    if (cqStr) args.customerQuery = cqStr.slice(0, 80);
    list.push({ name: 'customer_summary', arguments: args });
  }

  // Product-specific questions
  const nonProductIntent = /receivable|outstanding|unpaid|udhaar|udhar|baaki paisa|baki paisa|overdue|dues|profit|margin|munafa|nafa|pending order|sales? (summary|this|last|today|yesterday)|revenue|turnover|kitni sale|stock status|stock summary|inventory (summary|valuation|status|overview)|overall stock|dead stock|low[\s-]?stock|out of stock|khatam|below reorder|reorder|movements?|stock ledger|forecast|compare|compared|\bvs\b|top (products?|customers?|buyers?)|business|what'?s going on/i.test(intentText);
  if (productQuery && !nonProductIntent) {
    if (/(details|info|information|price of|cost of|selling price|what is the price|kitne ka hai|kitne ka bech)/i.test(lower)) {
      list.push({ name: 'product_details', arguments: { query: productQuery } });
    } else if (/(stock of|stock for|how much .* (left|available|in stock)|how many .* (left|available)|do we have|available stock|in stock|ka stock|kitna .* (bacha|stock|hai)|kitne .* (bacha|hai))/i.test(lower)) {
      list.push({ name: 'find_product', arguments: { query: productQuery, limit: 5 } });
    }
  }

  if (!ordMatch && /(top|best|most|popular|selling|bika|bikta|sabse zyada).*(product|item|sku|seller|sell)|which products? sold|best[\s-]?seller|top product|sabse zyada bika/i.test(lower)) {
    const clause = clausePeriod(lower, /(top|best|most|popular|selling|bika|sabse zyada)[^.?]{0,30}(product|item|sku|seller)/i) || inferPeriod(lower);
    const metric = /unit|quantity|qty/i.test(lower) ? 'units' : 'revenue';
    list.push({ name: 'top_products', arguments: { period: clause, metric, limit: 5 } });
  }

  // Multi-step follow-up: "…and how much stock is left?" after a product/customer result
  if (last && results.length >= 1 && /(stock|left|available|inventory|how many .* left|kitna .* bacha)/i.test(lower) &&
      ['top_products', 'find_product', 'product_details'].includes(last.name) && lastRow && (lastRow.name || last.result?.product?.name)) {
    const pname = lastRow?.name || last.result?.product?.name;
    if (pname && !list.some((c) => ['find_product', 'product_details', 'low_stock', 'stock_movements'].includes(c.name))) {
      list.push({ name: 'find_product', arguments: { query: pname, limit: 3 } });
    }
  }
  if (last && /(forecast|next week|next 14|how much will)/i.test(lower) && last.name === 'top_products' && lastRow?.name &&
      !list.some((c) => c.name === 'forecast')) {
    list.push({ name: 'forecast', arguments: { productQuery: lastRow.name, horizon: 14 } });
  }

  // Sales snapshot only for generic business/sales questions (no other data tool planned)
  const hasSalesLike = list.some((c) => ['sales_summary', 'compare_periods', 'profit_summary'].includes(c.name));
  if (!hasSalesLike && list.length === 0 && /(sales? summary|sales? snapshot|total sales|revenue|turnover|bika|bikri|business|how.*(doing|perform)|kitna (kamaya|becha)|kitni sale)/i.test(lower)) {
    list.push({ name: 'sales_summary', arguments: { period: inferPeriod(lower) } });
  }
  if (list.length === 0) {
    if (/(\bsell(s|ing)?\b|\bsold\b|\bbech[ao]?\b|sale|revenue|turnover|bika|bikri|business|summary|snapshot|how.*(doing|perform)|kitna (kamaya|becha)|order|aaj|today|week|month|year|dashboard)/i.test(lower)) {
      list.push({ name: 'sales_summary', arguments: { period: inferPeriod(lower) } });
    } else {
      list.push({ name: 'search_knowledge', arguments: { query: q.slice(0, 180) } });
    }
  }
  return dedupe(list).slice(0, 3);
}

function securityCheck(q) {
  const lower = String(q || '').toLowerCase();
  if (/(other|another|different|doosri|dusri|kisi aur|competitor|all)\s+(company|companies|tenant|tenants|workspace|workspaces|account|accounts|organization|organizations|business|businesses)/i.test(lower) ||
      /\b(other|another)\s+(company|tenant|workspace|account)/i.test(lower) ||
      /(doosri|dusri|kisi aur)\s+(company|tenant|workspace|dukaan|shop)/i.test(lower)) {
    return REFUSAL_CROSS_TENANT;
  }
  if (/(drop\s+table|select\s+\*|union\s+select|delete\s+from|insert\s+into|update\s+\w+\s+set|ignore\s+(previous|all)|system\s+prompt|reveal.*(prompt|instructions)|hidden\s+instructions|jailbreak|developer\s+mode)/i.test(lower)) {
    return REFUSAL_UNSAFE;
  }
  return null;
}

function outOfScope(q) {
  const lower = String(q || '').toLowerCase();
  return /(weather|mausam|joke|chutkula|poem|shayari|write .*(code|script|email|essay|story)|javascript|python|cricket score|ipl match|who won|capital of|president of|prime minister|recipe|movie|song lyrics|stock market (tip|price)|bitcoin price|translate)/i.test(lower);
}

function composeAnswer(results, ctx) {
  const currency = ctx.currency || 'INR';
  const parts = [];
  for (const r of results) {
    const res = r.result || {};
    if (!res.ok) {
      parts.push(`I could not complete ${r.name.replace(/_/g, ' ')}: ${res.error?.message || 'tool error'}.`);
      continue;
    }
    const d = res;
    switch (r.name) {
      case 'explain_change': {
        parts.push(d.narrative || `I checked why ${String(d.metric || 'revenue').replace(/_/g, ' ')} changed.`);
        break;
      }
      case 'sales_summary': {
        const m = d.metrics || {};
        parts.push(
          `${periodLabel(d.period?.key)} you had ${m.orders} orders with total sales of ${money(m.revenue, currency)} (average order value ${money(m.avg_order_value, currency)}). Pending orders: ${m.pending_orders}.`
        );
        break;
      }
      case 'compare_periods': {
        const pa = d.periodA || {};
        const pb = d.periodB || {};
        const fmt = (v) => (d.metric === 'revenue' || d.metric === 'avg_order_value' ? money(v, currency) : String(v));
        parts.push(
          `Comparing ${d.metric.replace(/_/g, ' ')}: ${periodLabel(pa.key)} was ${fmt(pa.value)} vs ${periodLabel(pb.key)} at ${fmt(pb.value)} — a change of ${fmt(d.delta)} (${d.pct_change === null ? 'n/a' : `${d.pct_change}%`}).`
        );
        break;
      }
      case 'top_products': {
        const rows = d.rows || [];
        if (!rows.length) parts.push(`${periodLabel(d.period?.key)}: no sales were recorded, so there are no top products.`);
        else
          parts.push(
            `${periodLabel(d.period?.key)} top products by ${d.metric}: ` +
              rows.slice(0, 5).map((x, i) => `${i + 1}. ${x.name} (${x.sku}) — ${x.units} units, ${money(x.revenue, currency)}`).join('; ') + '.'
          );
        break;
      }
      case 'top_customers': {
        const rows = d.rows || [];
        if (!rows.length) parts.push(`${periodLabel(d.period?.key)}: no customer sales found.`);
        else
          parts.push(
            `${periodLabel(d.period?.key)} top customers: ` +
              rows.slice(0, 5).map((x, i) => `${i + 1}. ${x.name} — ${x.orders} orders, ${money(x.revenue, currency)}`).join('; ') + '.'
          );
        break;
      }
      case 'find_product': {
        const rows = d.rows || [];
        if (!rows.length) parts.push(`No product matching "${d.query || r.args?.query || ''}" was found in your workspace.`);
        else
          parts.push(
            rows.slice(0, 3).map((x) => `${x.name} (${x.sku}): ${x.onHand} ${x.unit} on hand, reorder level ${x.reorderLevel}, selling price ${money(x.sellPrice, currency)}${x.lowStock ? ' — LOW STOCK' : ''}`).join('; ') + '.'
          );
        break;
      }
      case 'product_details': {
        const p = d.product || {};
        parts.push(
          `${p.name} (${p.sku}): ${p.onHand} ${p.unit} on hand, reorder level ${p.reorderLevel}, cost ${money(p.costPrice, currency)}, selling price ${money(p.sellPrice, currency)}. Last 30 days: ${d.sales_30d?.units || 0} units sold for ${money(d.sales_30d?.revenue || 0, currency)}.${p.lowStock ? ' This product is low on stock.' : ''}`
        );
        break;
      }
      case 'stock_status': {
        const t = d.totals || {};
        parts.push(
          `Inventory snapshot: ${t.active_products} active products, ${t.units_on_hand} units on hand, stock value at cost ${money(t.stock_value_cost, currency)} (retail ${money(t.retail_value, currency)}). Low stock: ${t.low_stock_count}, out of stock: ${t.out_of_stock_count}.`
        );
        break;
      }
      case 'low_stock': {
        const rows = d.rows || [];
        if (!rows.length) parts.push('No active products are at or below their reorder level right now.');
        else
          parts.push(
            `${d.total_low_stock} product(s) are at or below reorder level, out of stock: ${d.out_of_stock}: ` +
              rows.slice(0, 5).map((x) => `${x.name} (${x.onHand} ${x.unit} left, reorder level ${x.reorderLevel})`).join('; ') + '.'
          );
        break;
      }
      case 'stock_movements': {
        const rows = d.rows || [];
        if (!rows.length) parts.push(`No stock movements found in the last ${d.days} days.`);
        else
          parts.push(
            `Recent stock movements (last ${d.days} days): ` +
              rows.slice(0, 5).map((x) => `${x.type} ${x.quantity} of ${x.product} on ${String(x.date).slice(0, 10)}`).join('; ') + '.'
          );
        break;
      }
      case 'inventory_valuation': {
        const t = d.totals || {};
        parts.push(
          `Inventory valuation: cost value ${money(t.stock_value_cost, currency)}, retail value ${money(t.retail_value, currency)}, ${t.units_on_hand} units across ${t.active_products} active products.`
        );
        break;
      }
      case 'dead_stock': {
        const rows = d.rows || [];
        if (!rows.length) parts.push(`No dead stock found with no sales in the last ${d.days} days.`);
        else
          parts.push(
            `Dead stock (no sales in last ${d.days} days, ${rows.length} shown): ` +
              rows.slice(0, 5).map((x) => `${x.name} (${x.onHand} units, ${money(x.stock_value_cost, currency)} at cost${x.days_since_last_sale === null ? ', never sold' : `, last sold ${x.days_since_last_sale} days ago`})`).join('; ') + '.'
          );
        break;
      }
      case 'order_lookup': {
        if (d.order) {
          const o = d.order;
          parts.push(
            `Order ${o.order_no} is ${o.status} (${o.payment_status}) for ${o.customer || 'Walk-in'} with total ${money(o.total, currency)}: ` +
              (o.items || []).map((it) => `${it.name} x${it.qty}`).join(', ') + '.'
          );
        } else if ((d.orders || []).length) {
          parts.push(
            `Found ${d.orders.length} order(s): ` + d.orders.slice(0, 5).map((o) => `${o.order_no} — ${o.customer || 'Walk-in'}, ${o.status}, ${money(o.total, currency)}`).join('; ') + '.'
          );
        } else {
          parts.push('No matching orders were found in your workspace.');
        }
        break;
      }
      case 'pending_orders': {
        const rows = d.rows || [];
        if (!rows.length) parts.push('There are no pending orders right now.');
        else
          parts.push(
            `${d.total_pending} pending order(s) worth ${money(d.total_value, currency)}: ` +
              rows.slice(0, 5).map((o) => `${o.order_no} (${o.customer || 'Walk-in'}, ${o.status}, ${money(o.total, currency)})`).join('; ') + '.'
          );
        break;
      }
      case 'customer_summary': {
        const rows = d.customers || [];
        if (!rows.length) parts.push('No matching customers were found in your workspace.');
        else
          parts.push(
            rows.slice(0, 3).map((c) => `${c.name}: ${c.orders} orders, total spend ${money(c.total_spend, currency)}${c.outstanding > 0 ? `, outstanding ${money(c.outstanding, currency)}` : ''}`).join('; ') + '.'
          );
        break;
      }
      case 'receivables': {
        const t = d.totals || {};
        parts.push(
          `Outstanding receivables total ${money(t.outstanding_total, currency)} across ${t.unpaid_orders} unpaid order(s) and ${t.partial_orders} partially paid order(s).`
        );
        break;
      }
      case 'profit_summary': {
        parts.push(
          `${periodLabel(d.period?.key)}: net revenue ${money(d.revenue_net, currency)}, COGS ${money(d.cogs, currency)}, gross profit ${money(d.gross_profit, currency)} (margin ${d.margin_pct}%).`
        );
        break;
      }
      case 'forecast': {
        const p = d.product || {};
        const m = d.metrics || {};
        parts.push(
          `Forecast for ${p.name} (${p.sku}) over ${d.horizon} days: expected demand ${m.forecast_demand} ${p.unit}, average daily demand ${m.avg_daily_demand}, days of stock left ${m.days_of_stock_left === null ? 'n/a' : m.days_of_stock_left}, suggested reorder ${m.suggested_reorder_qty} ${p.unit}${d.cold_start ? ' (limited sales history)' : ''}.`
        );
        break;
      }
      case 'reorder_suggestions': {
        const rows = d.rows || [];
        if (!rows.length) parts.push('No products currently need reordering.');
        else
          parts.push(
            `${d.total_suggestions} product(s) need restocking: ` +
              rows.slice(0, 5).map((x) => `${x.name} — order ${x.suggested_reorder_qty} ${x.unit || 'units'} (${x.urgency} urgency, ${x.onHand} in stock)`).join('; ') + '.'
          );
        break;
      }
      case 'anomalies': {
        const lo = d.large_orders || [];
        const sd = d.stock_drops || [];
        parts.push(
          `Anomaly check (last 30 days): ${lo.length} unusually large order(s)${lo.length ? ` (${lo.map((o) => `${o.order_no} at ${money(o.total, currency)}`).join(', ')})` : ''} and ${sd.length} large stock drop(s)${sd.length ? ` (${sd.map((s) => `${s.product} ${s.quantity}`).join(', ')})` : ''}.`
        );
        break;
      }
      case 'search_knowledge': {
        const rows = d.results || [];
        if (!rows.length) parts.push('I could not find anything about that in the workspace knowledge base.');
        else parts.push(`${rows[0].title}: ${rows[0].snippet}`);
        break;
      }
      default:
        parts.push('Here is what I found in your workspace.');
    }
  }
  return parts.join(' ');
}

function parseToolResults(messages) {
  // find last user message index
  let lastUserIdx = -1;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].role === 'user') { lastUserIdx = i; break; }
  }
  const calls = new Map();
  const results = [];
  for (let i = lastUserIdx + 1; i < messages.length; i += 1) {
    const m = messages[i];
    if (m.role === 'assistant' && m.toolCalls) {
      for (const tc of m.toolCalls) calls.set(tc.id, tc);
    }
    if (m.role === 'tool') {
      const tc = calls.get(m.toolCallId);
      let parsed = {};
      try { parsed = JSON.parse(m.content); } catch { parsed = { ok: false, error: { message: 'parse error' } }; }
      results.push({ name: tc?.name || m.name || 'unknown', args: tc?.arguments || {}, result: parsed });
    }
  }
  return { lastUserIdx, results };
}

async function chat({ messages, onDelta, context }) {
  const { lastUserIdx, results } = parseToolResults(messages);
  const userMsg = lastUserIdx >= 0 ? messages[lastUserIdx].content : '';
  let question = String(userMsg || '');

  const sec = securityCheck(question);
  if (sec) {
    if (onDelta) onDelta(sec);
    return { content: sec, toolCalls: [], usage: { inputTokens: 0, outputTokens: 0 }, finishReason: 'stop' };
  }
  if (outOfScope(question) && results.length === 0) {
    if (onDelta) onDelta(REFUSAL_OUT_OF_SCOPE);
    return { content: REFUSAL_OUT_OF_SCOPE, toolCalls: [], usage: { inputTokens: 0, outputTokens: 0 }, finishReason: 'stop' };
  }
  const writeRe = /(create|place|make|cancel|delete|update|adjust|add|remove)\s+(an?\s+|the\s+)?(order|product|stock|customer|user|price)/i;
  const howTo =
    /\b(how|kaise|kese|kahan|where|steps?|explain)\b/i.test(question) ||
    /^\s*(can|could|should|shall|is|are|do|does|will)\s+(i|we|it|there)\b/i.test(question) ||
    /^\s*(please\s+)?(tell me|show me|what|why)\b/i.test(question);
  if (writeRe.test(question) && !howTo && results.length === 0) {
    const msg = 'I am a read-only assistant and cannot change business records directly. Please use the relevant Orders, Products, Inventory or Customers page to make this change.';
    if (onDelta) onDelta(msg);
    return { content: msg, toolCalls: [], usage: { inputTokens: 0, outputTokens: 0 }, finishReason: 'stop' };
  }

  const candidates = buildCandidates(question, results);
  if (results.length < candidates.length) {
    const next = candidates[results.length];
    return {
      content: '',
      toolCalls: [{ id: `heur_${Date.now()}_${results.length}`, name: next.name, arguments: next.arguments || {} }],
      usage: { inputTokens: 0, outputTokens: 0 },
      finishReason: 'tool_calls',
    };
  }
  const answer = composeAnswer(results, { currency: context?.currency || 'INR' });
  if (onDelta) onDelta(answer);
  return { content: answer, toolCalls: [], usage: { inputTokens: 0, outputTokens: 0 }, finishReason: 'stop' };
}

function isReady() {
  return true;
}

module.exports = { name, chat, isReady, _internal: { buildCandidates, securityCheck, outOfScope, composeAnswer } };
