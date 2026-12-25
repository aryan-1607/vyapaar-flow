// Phase 5 proactive insights: deterministic workspace digest, "why did it change"
// driver analysis and anomaly narratives. Every number comes from SQL / tools;
// narratives are templates around those numbers (never invented).
const { query } = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { PERIOD_KEYS, periodPredicate, periodLabel } = require('./periods');
const { fmtMoney } = require('./blocks');
const usageService = require('./usage');

const NON_CANCELLED = "o.status NOT IN ('CANCELLED','RETURNED')";
const n = (v) => Number(v || 0);
const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

function pctChange(current, previous) {
  if (!previous) return null;
  return round2(((current - previous) / previous) * 100);
}

function fmtPct(v) {
  if (v === null || v === undefined) return 'n/a';
  return `${v >= 0 ? '+' : ''}${v}%`;
}

function directionWord(delta) {
  if (delta > 0) return 'up';
  if (delta < 0) return 'down';
  return 'flat';
}

async function buildContext(tenantId, role) {
  const t = await usageService.getTenantContext(tenantId);
  return {
    tenantId: t.tenantId,
    userId: null,
    role: role || 'manager',
    currency: t.currency,
    timezone: t.timezone,
    plan: t.plan,
    tenantName: t.tenantName,
    asOf: new Date().toISOString(),
  };
}

// ------------------------------------------------------------------ why analysis (tool + API + digest)
async function explainChange(ctx, { metric = 'revenue', periodA = 'this_month', periodB = 'last_month' } = {}) {
  const cur = ctx.currency || 'INR';
  if (!PERIOD_KEYS.includes(periodA) || !PERIOD_KEYS.includes(periodB)) {
    throw new ApiError(400, `Unsupported period. Use one of: ${PERIOD_KEYS.join(', ')}`, 'VALIDATION_ERROR');
  }
  const predA = periodPredicate(periodA, '$2');
  const predB = periodPredicate(periodB, '$2');

  const [{ rows: headRows }, { rows: driverRows }] = await Promise.all([
    query(
      `SELECT
         COALESCE(sum(o.total) FILTER (WHERE ${NON_CANCELLED} AND ${predA}), 0)::float8 AS a_rev,
         COALESCE(sum(o.total) FILTER (WHERE ${NON_CANCELLED} AND ${predB}), 0)::float8 AS b_rev,
         count(*) FILTER (WHERE ${NON_CANCELLED} AND ${predA})::int AS a_orders,
         count(*) FILTER (WHERE ${NON_CANCELLED} AND ${predB})::int AS b_orders,
         COALESCE(avg(o.total) FILTER (WHERE ${NON_CANCELLED} AND ${predA}), 0)::float8 AS a_aov,
         COALESCE(avg(o.total) FILTER (WHERE ${NON_CANCELLED} AND ${predB}), 0)::float8 AS b_aov
       FROM orders o
      WHERE o.tenant_id = $1`,
      [ctx.tenantId, ctx.timezone]
    ),
    query(
      `SELECT p.id, p.name, p.sku, p.unit,
              COALESCE(sum(oi.line_total) FILTER (WHERE ${NON_CANCELLED} AND ${predA}), 0)::float8 AS a_rev,
              COALESCE(sum(oi.line_total) FILTER (WHERE ${NON_CANCELLED} AND ${predB}), 0)::float8 AS b_rev,
              COALESCE(sum(oi.qty) FILTER (WHERE ${NON_CANCELLED} AND ${predA}), 0)::float8 AS a_units,
              COALESCE(sum(oi.qty) FILTER (WHERE ${NON_CANCELLED} AND ${predB}), 0)::float8 AS b_units,
              count(DISTINCT o.id) FILTER (WHERE ${NON_CANCELLED} AND ${predA})::int AS a_orders,
              count(DISTINCT o.id) FILTER (WHERE ${NON_CANCELLED} AND ${predB})::int AS b_orders
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id AND o.tenant_id = oi.tenant_id
         JOIN products p ON p.id = oi.product_id AND p.tenant_id = oi.tenant_id
        WHERE oi.tenant_id = $1
        GROUP BY p.id, p.name, p.sku, p.unit`,
      [ctx.tenantId, ctx.timezone]
    ),
  ]);

  const h = headRows[0] || {};
  const aRev = round2(h.a_rev);
  const bRev = round2(h.b_rev);
  const aOrders = n(h.a_orders);
  const bOrders = n(h.b_orders);
  const aAov = round2(h.a_aov);
  const bAov = round2(h.b_aov);

  // Revenue identity: revenue = orders × AOV. Attribute the change to volume vs value.
  const ordersEffect = round2((aOrders - bOrders) * bAov);
  const aovEffect = round2((aAov - bAov) * aOrders);

  const metricKey = ['revenue', 'orders', 'avg_order_value'].includes(metric) ? metric : 'revenue';
  const current = metricKey === 'revenue' ? aRev : metricKey === 'orders' ? aOrders : aAov;
  const previous = metricKey === 'revenue' ? bRev : metricKey === 'orders' ? bOrders : bAov;
  const delta = round2(current - previous);
  const pct = pctChange(current, previous);

  const driverMetric = metricKey === 'orders' ? 'orders' : 'revenue';
  const drivers = driverRows
    .map((r) => {
      const dr = round2(r.a_rev - r.b_rev);
      const dOrders = n(r.a_orders) - n(r.b_orders);
      const primary = driverMetric === 'orders' ? dOrders : dr;
      return {
        id: r.id,
        name: r.name,
        sku: r.sku,
        unit: r.unit,
        current: driverMetric === 'orders' ? n(r.a_orders) : round2(r.a_rev),
        previous: driverMetric === 'orders' ? n(r.b_orders) : round2(r.b_rev),
        delta: primary,
        revenue_current: round2(r.a_rev),
        revenue_previous: round2(r.b_rev),
        revenue_delta: dr,
        units_current: n(r.a_units),
        units_previous: n(r.b_units),
        orders_current: n(r.a_orders),
        orders_previous: n(r.b_orders),
        direction: directionWord(primary),
      };
    })
    .filter((d) => d.delta !== 0 || d.revenue_delta !== 0)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || Math.abs(b.revenue_delta) - Math.abs(a.revenue_delta))
    .slice(0, 5);

  const fmtDriverVal = (v) => (driverMetric === 'orders' ? String(n(v)) : fmtMoney(v, cur));
  const top = drivers[0] || null;
  const labelA = periodLabel(periodA);
  const labelB = periodLabel(periodB);

  const effectSentence =
    `Order volume ${ordersEffect >= 0 ? 'added' : 'reduced'} ${fmtMoney(Math.abs(ordersEffect), cur)} ` +
    `(${aOrders} orders vs ${bOrders}), while average order value ${aovEffect >= 0 ? 'added' : 'reduced'} ` +
    `${fmtMoney(Math.abs(aovEffect), cur)} (${fmtMoney(aAov, cur)} vs ${fmtMoney(bAov, cur)}).`;
  const driverSentence = top
    ? `The biggest product driver was ${top.name} (${top.sku}), ${directionWord(top.delta)} ${fmtDriverVal(Math.abs(top.delta))} (${fmtDriverVal(top.current)} vs ${fmtDriverVal(top.previous)}).`
    : 'No product-level sales were recorded in either period.';

  let narrative;
  if (metricKey === 'revenue') {
    if (aRev === 0 && bRev === 0) {
      narrative = `No sales were recorded in ${labelA} or ${labelB}, so there is no revenue change to explain.`;
    } else if (bRev === 0) {
      narrative = `${labelA} revenue is ${fmtMoney(aRev, cur)} across ${aOrders} orders. ${labelB} had no recorded sales, so there is no comparable base. ${driverSentence}`;
    } else {
      narrative = `${labelA} revenue is ${fmtMoney(aRev, cur)}, ${directionWord(delta)} ${fmtMoney(Math.abs(delta), cur)} (${fmtPct(pct)}) from ${fmtMoney(bRev, cur)} in ${labelB}. ${effectSentence} ${driverSentence}`;
    }
  } else if (metricKey === 'orders') {
    narrative = `${labelA} has ${aOrders} orders versus ${bOrders} in ${labelB} (${delta >= 0 ? '+' : ''}${delta}, ${fmtPct(pct)}). Average order value was ${fmtMoney(aAov, cur)} vs ${fmtMoney(bAov, cur)}. ${driverSentence}`;
  } else {
    narrative = `${labelA} average order value is ${fmtMoney(aAov, cur)} versus ${fmtMoney(bAov, cur)} in ${labelB} (${directionWord(delta)} ${fmtMoney(Math.abs(delta), cur)}, ${fmtPct(pct)}). ${effectSentence}`;
  }

  return {
    metric: metricKey,
    periodA: { key: periodA, label: labelA, value: current },
    periodB: { key: periodB, label: labelB, value: previous },
    current,
    previous,
    delta,
    pct_change: pct,
    direction: directionWord(delta),
    decomposition: {
      revenue_current: aRev,
      revenue_previous: bRev,
      revenue_delta: round2(aRev - bRev),
      orders_current: aOrders,
      orders_previous: bOrders,
      avg_order_value_current: aAov,
      avg_order_value_previous: bAov,
      orders_effect: ordersEffect,
      aov_effect: aovEffect,
    },
    drivers,
    top_driver: top,
    narrative,
    note: 'All figures exclude CANCELLED and RETURNED orders. Periods are computed in the workspace timezone.',
  };
}

// ------------------------------------------------------------------ workspace digest
async function last7DaysRevenue(tenantId, timezone) {
  const { rows } = await query(
    `WITH days AS (
       SELECT generate_series(
         date_trunc('day', now() AT TIME ZONE $2) - interval '6 days',
         date_trunc('day', now() AT TIME ZONE $2),
         interval '1 day'
       ) AS day_start
     )
     SELECT to_char(d.day_start, 'YYYY-MM-DD') AS day,
            COALESCE(sum(o.total), 0)::float8 AS revenue,
            count(o.id)::int AS orders
       FROM days d
       LEFT JOIN orders o
         ON o.tenant_id = $1
        AND o.status NOT IN ('CANCELLED', 'RETURNED')
        AND (o.created_at AT TIME ZONE $2) >= d.day_start
        AND (o.created_at AT TIME ZONE $2) < d.day_start + interval '1 day'
      GROUP BY d.day_start
      ORDER BY d.day_start`,
    [tenantId, timezone]
  );
  return rows.map((r) => ({ day: r.day, revenue: round2(r.revenue), orders: n(r.orders) }));
}

async function digest(tenantId, role = 'manager') {
  const registry = require('./tools');
  const ctx = await buildContext(tenantId, role);
  const cur = ctx.currency;

  const [
    today,
    thisMonth,
    lastMonth,
    cmpRevenue,
    cmpOrders,
    profit,
    receivables,
    lowStock,
    deadStock,
    reorder,
    anomalies,
    topProducts,
    topCustomers,
    sparkline,
  ] = await Promise.all([
    registry.runTool('sales_summary', { period: 'today' }, ctx),
    registry.runTool('sales_summary', { period: 'this_month' }, ctx),
    registry.runTool('sales_summary', { period: 'last_month' }, ctx),
    registry.runTool('compare_periods', { metric: 'revenue', periodA: 'this_month', periodB: 'last_month' }, ctx),
    registry.runTool('compare_periods', { metric: 'orders', periodA: 'this_month', periodB: 'last_month' }, ctx),
    registry.runTool('profit_summary', { period: 'this_month' }, ctx),
    registry.runTool('receivables', { limit: 5 }, ctx),
    registry.runTool('low_stock', { limit: 8 }, ctx),
    registry.runTool('dead_stock', { days: 60, limit: 5 }, ctx),
    registry.runTool('reorder_suggestions', { limit: 5 }, ctx),
    registry.runTool('anomalies', {}, ctx),
    registry.runTool('top_products', { period: 'this_month', metric: 'revenue', limit: 3 }, ctx),
    registry.runTool('top_customers', { period: 'this_month', limit: 3 }, ctx),
    last7DaysRevenue(tenantId, ctx.timezone),
  ]);

  const ok = (r) => (r && r.ok ? r : {});
  const tm = ok(thisMonth).metrics || {};
  const lm = ok(lastMonth).metrics || {};
  const td = ok(today).metrics || {};
  const cr = ok(cmpRevenue);
  const co = ok(cmpOrders);
  const pf = ok(profit);
  const rc = ok(receivables).totals || {};
  const ls = ok(lowStock);
  const ds = ok(deadStock);
  const ro = ok(reorder);
  const an = ok(anomalies);
  const tp = ok(topProducts).rows || [];
  const tc = ok(topCustomers).rows || [];

  const revenue = round2(tm.revenue);
  const orders = n(tm.orders);
  const lastRevenue = round2(lm.revenue);
  const lastOrders = n(lm.orders);
  const revenueDelta = cr.ok ? round2(cr.delta) : round2(revenue - lastRevenue);
  const revenuePct = cr.ok ? cr.pct_change : pctChange(revenue, lastRevenue);
  const outstanding = round2(rc.outstanding_total);
  const lowCount = n(ls.total_low_stock);
  const outCount = n(ls.out_of_stock);
  const deadCount = n(ds.total_dead);
  const deadValue = (ds.rows || []).reduce((a, r) => a + n(r.stock_value_cost), 0);
  const suggestionCount = n(ro.total_suggestions);
  const highUrgency = n(ro.high_urgency);
  const largeOrders = an.large_orders || [];
  const stockDrops = an.stock_drops || [];

  const metrics = {
    today_revenue: round2(td.revenue),
    today_orders: n(td.orders),
    month_revenue: revenue,
    month_orders: orders,
    month_avg_order_value: round2(tm.avg_order_value),
    last_month_revenue: lastRevenue,
    last_month_orders: lastOrders,
    revenue_delta: revenueDelta,
    revenue_pct_change: revenuePct,
    orders_delta: co.ok ? round2(co.delta) : orders - lastOrders,
    gross_profit: round2(pf.gross_profit),
    margin_pct: round2(pf.margin_pct),
    receivables_outstanding: outstanding,
    unpaid_orders: n(rc.unpaid_orders),
    partial_orders: n(rc.partial_orders),
    low_stock_count: lowCount,
    out_of_stock_count: outCount,
    dead_stock_count: deadCount,
    dead_stock_value: round2(deadValue),
    reorder_count: suggestionCount,
    high_urgency_reorders: highUrgency,
    large_orders_count: largeOrders.length,
    stock_drops_count: stockDrops.length,
  };

  const highlights = [];
  highlights.push({
    id: 'sales',
    tone: revenueDelta > 0 ? 'positive' : revenueDelta < 0 ? 'warning' : 'neutral',
    title: `Sales · ${fmtMoney(revenue, cur)} this month`,
    detail:
      lastRevenue > 0
        ? `${orders} orders vs ${lastOrders} last month — ${directionWord(revenueDelta)} ${fmtMoney(Math.abs(revenueDelta), cur)} (${fmtPct(revenuePct)}).`
        : `${orders} orders this month. Last month had no recorded sales.`,
  });
  highlights.push({
    id: 'profit',
    tone: 'neutral',
    title: `Gross profit · ${fmtMoney(pf.gross_profit, cur)}`,
    detail: `Margin ${round2(pf.margin_pct)}% this month (net revenue ${fmtMoney(pf.revenue_net, cur)} − COGS ${fmtMoney(pf.cogs, cur)}).`,
  });
  highlights.push({
    id: 'receivables',
    tone: outstanding > 0 ? 'warning' : 'positive',
    title: `Receivables · ${fmtMoney(outstanding, cur)} outstanding`,
    detail:
      outstanding > 0
        ? `${n(rc.unpaid_orders)} unpaid and ${n(rc.partial_orders)} partial orders are pending payment.`
        : 'No outstanding customer payments.',
  });
  highlights.push({
    id: 'stock',
    tone: lowCount > 0 ? 'warning' : 'positive',
    title: `Stock health · ${lowCount} low, ${outCount} out of stock`,
    detail:
      lowCount > 0
        ? `Reorder now: ${(ls.rows || []).slice(0, 3).map((r) => r.name).join(', ')}${lowCount > 3 ? ', …' : ''}.`
        : 'All active products are above their reorder level.',
  });
  highlights.push({
    id: 'reorders',
    tone: highUrgency > 0 ? 'warning' : suggestionCount > 0 ? 'neutral' : 'positive',
    title: `Reorders · ${suggestionCount} suggestion${suggestionCount === 1 ? '' : 's'}`,
    detail:
      suggestionCount > 0
        ? `${highUrgency} high urgency. Top: ${(ro.rows || []).slice(0, 2).map((r) => `${r.name} (${r.suggested_reorder_qty})`).join(', ')}.`
        : 'No restocking needed right now.',
  });
  if (deadCount > 0) {
    highlights.push({
      id: 'dead_stock',
      tone: 'warning',
      title: `Dead stock · ${deadCount} item${deadCount === 1 ? '' : 's'} (${fmtMoney(deadValue, cur)})`,
      detail: `No sales in the last ${n(ds.days) || 60} days: ${(ds.rows || []).slice(0, 3).map((r) => r.name).join(', ')}.`,
    });
  }
  if (largeOrders.length || stockDrops.length) {
    highlights.push({
      id: 'anomalies',
      tone: 'warning',
      title: `Anomalies · ${largeOrders.length} large order${largeOrders.length === 1 ? '' : 's'}, ${stockDrops.length} stock drop${stockDrops.length === 1 ? '' : 's'}`,
      detail: an.narrative || 'Unusual activity detected in the last 30 days.',
    });
  }
  if (tp.length) {
    highlights.push({
      id: 'top_product',
      tone: 'positive',
      title: `Top product · ${tp[0].name}`,
      detail: `${n(tp[0].units)} units sold for ${fmtMoney(tp[0].revenue, cur)} this month.`,
    });
  }
  if (tc.length) {
    highlights.push({
      id: 'top_customer',
      tone: 'positive',
      title: `Top customer · ${tc[0].name}`,
      detail: `${n(tc[0].orders)} orders worth ${fmtMoney(tc[0].revenue, cur)} this month.`,
    });
  }

  const sentences = [];
  sentences.push(
    `This month you have booked ${fmtMoney(revenue, cur)} across ${orders} orders` +
      (lastRevenue > 0
        ? `, ${directionWord(revenueDelta)} ${fmtPct(revenuePct)} versus last month (${fmtMoney(lastRevenue, cur)}).`
        : `. Last month had no recorded sales.`)
  );
  sentences.push(`Gross profit is ${fmtMoney(pf.gross_profit, cur)} at a ${round2(pf.margin_pct)}% margin.`);
  sentences.push(
    `You have ${lowCount} low-stock item${lowCount === 1 ? '' : 's'} (${outCount} out of stock), ` +
      `${n(rc.unpaid_orders) + n(rc.partial_orders)} order${n(rc.unpaid_orders) + n(rc.partial_orders) === 1 ? '' : 's'} with ${fmtMoney(outstanding, cur)} outstanding, ` +
      `and ${suggestionCount} reorder suggestion${suggestionCount === 1 ? '' : 's'}.`
  );
  if (largeOrders.length || stockDrops.length) {
    sentences.push(
      `The anomaly scan flagged ${largeOrders.length} unusually large order${largeOrders.length === 1 ? '' : 's'} and ${stockDrops.length} large stock drop${stockDrops.length === 1 ? '' : 's'} in the last 30 days.`
    );
  }

  return {
    generatedAt: new Date().toISOString(),
    currency: cur,
    timezone: ctx.timezone,
    metrics,
    highlights,
    narrative: sentences.join(' '),
    sparkline,
    topProducts: tp,
    topCustomers: tc,
    lowStock: { total: lowCount, out_of_stock: outCount, rows: ls.rows || [] },
    reorders: { total: suggestionCount, high_urgency: highUrgency, rows: ro.rows || [] },
    receivables: {
      outstanding_total: outstanding,
      unpaid_orders: n(rc.unpaid_orders),
      partial_orders: n(rc.partial_orders),
      rows: ok(receivables).rows || [],
    },
    deadStock: { total: deadCount, value: round2(deadValue), days: n(ds.days) || 60, rows: ds.rows || [] },
    anomalies: {
      large_orders: largeOrders,
      stock_drops: stockDrops,
      narrative: an.narrative || 'No anomalies detected in the last 30 days.',
    },
  };
}

module.exports = { digest, explainChange, buildContext, last7DaysRevenue };
