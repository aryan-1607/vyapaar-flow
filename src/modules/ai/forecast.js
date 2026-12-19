const { query } = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { isValidTimezone } = require('../../utils/constants');
const { likePattern } = require('../../utils/like');

// N2: Demand Forecasting & Reorder Suggestions (tenant-scoped statistical engine)
// Uses damped exponential smoothing + weekday seasonality index with holdout backtest.

function addDaysIso(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function dayOfWeek(isoDate) {
  return new Date(`${isoDate}T00:00:00Z`).getUTCDay();
}

function computeForecast(series, horizonDays) {
  // series: [{ day: 'YYYY-MM-DD', qty: number }] sorted oldest -> newest
  const values = series.map((p) => Number(p.qty || 0));
  const nonZeroDays = values.filter((v) => v > 0).length;
  const totalSold = values.reduce((a, b) => a + b, 0);
  const coldStart = nonZeroDays < 5 || totalSold < 5;

  // Exponential smoothing (alpha = 0.25)
  const alpha = 0.25;
  let level = values.length ? values[0] : 0;
  for (let i = 1; i < values.length; i += 1) {
    level = alpha * values[i] + (1 - alpha) * level;
  }

  // Day-of-week seasonality multipliers (clamped to avoid extreme spikes)
  const dowSums = Array(7).fill(0);
  const dowCounts = Array(7).fill(0);
  series.forEach((p) => {
    const dow = dayOfWeek(p.day);
    dowSums[dow] += Number(p.qty || 0);
    dowCounts[dow] += 1;
  });
  const globalAvg = values.length ? totalSold / values.length : 0;
  const seasonal = Array(7).fill(1);
  if (!coldStart && globalAvg > 0) {
    for (let d = 0; d < 7; d += 1) {
      const avg = dowCounts[d] ? dowSums[d] / dowCounts[d] : globalAvg;
      const ratio = avg / globalAvg;
      seasonal[d] = Math.max(0.6, Math.min(1.5, ratio));
    }
  }

  // Backtest on last 14 days (if >= 28 days history)
  let mae = null;
  let mape = null;
  if (values.length >= 28) {
    const trainLen = values.length - 14;
    let backLevel = values[0];
    for (let i = 1; i < trainLen; i += 1) {
      backLevel = alpha * values[i] + (1 - alpha) * backLevel;
    }
    let absErr = 0;
    let pctErr = 0;
    let pctCount = 0;
    for (let i = trainLen; i < values.length; i += 1) {
      const pred = Math.max(0, backLevel * seasonal[dayOfWeek(series[i].day)]);
      const actual = values[i];
      absErr += Math.abs(actual - pred);
      if (actual > 0) {
        pctErr += Math.abs(actual - pred) / actual;
        pctCount += 1;
      }
      backLevel = alpha * actual + (1 - alpha) * backLevel;
    }
    mae = Number((absErr / 14).toFixed(2));
    mape = pctCount > 0 ? Number(((pctErr / pctCount) * 100).toFixed(1)) : null;
  }

  const lastDay = series.length ? series[series.length - 1].day : new Date().toISOString().slice(0, 10);
  const recentAvg = values.length ? values.slice(-30).reduce((a, b) => a + b, 0) / Math.min(30, values.length) : 0;
  const baseRate = level > 0 ? level * 0.65 + recentAvg * 0.35 : recentAvg;

  const forecast = [];
  let totalDemand = 0;
  for (let h = 1; h <= horizonDays; h += 1) {
    const day = addDaysIso(lastDay, h);
    const predicted = Math.max(0, Math.round(baseRate * seasonal[dayOfWeek(day)] * 10) / 10);
    const band = Math.max(1, Math.round((mae || predicted * 0.35) * 10) / 10);
    totalDemand += predicted;
    forecast.push({
      day,
      forecast: predicted,
      lower: Math.max(0, Math.round((predicted - band) * 10) / 10),
      upper: Math.round((predicted + band) * 10) / 10,
    });
  }

  return {
    model: coldStart ? 'Simple Moving Average (Cold Start)' : 'Holt-Seasonality EWMA v1',
    coldStart,
    nonZeroDays,
    totalSold,
    dailyRate: Number(baseRate.toFixed(2)),
    totalForecastDemand: Math.round(totalDemand),
    mae,
    mape,
    forecast,
  };
}

exports.listProducts = async (tenantId, search = '') => {
  const params = [tenantId];
  let where = `tenant_id = $1 AND status = 'active'`;
  if (search) {
    params.push(likePattern(search));
    where += ` AND (name ILIKE $${params.length} ESCAPE '\\' OR sku ILIKE $${params.length} ESCAPE '\\')`;
  }
  const { rows } = await query(
    `SELECT id, name, sku, unit, on_hand, reorder_level, sell_price, cost_price
       FROM products
      WHERE ${where}
      ORDER BY name ASC
      LIMIT 50`,
    params
  );
  return rows;
};

exports.forecast = async (tenantId, productId, horizon = 14) => {
  const safeHorizon = [7, 14, 30].includes(Number(horizon)) ? Number(horizon) : 14;

  const [tenantRes, productRes] = await Promise.all([
    query('SELECT timezone FROM tenants WHERE id = $1', [tenantId]),
    query(
      'SELECT id, name, sku, unit, on_hand, reorder_level, sell_price, cost_price FROM products WHERE id = $1 AND tenant_id = $2',
      [productId, tenantId]
    ),
  ]);
  const product = productRes.rows[0];
  if (!product) throw new ApiError(404, 'Product not found', 'NOT_FOUND');

  const rawTz = tenantRes.rows[0]?.timezone || 'Asia/Kolkata';
  const tz = isValidTimezone(rawTz) ? rawTz : 'UTC';

  // Fetch 120-day daily sales history
  const historyRes = await query(
    `WITH days AS (
       SELECT generate_series(
         date_trunc('day', now() AT TIME ZONE $3) - interval '119 days',
         date_trunc('day', now() AT TIME ZONE $3),
         interval '1 day'
       ) AS day_start
     )
     SELECT to_char(d.day_start, 'YYYY-MM-DD') AS day,
            COALESCE(sum(oi.qty), 0)::int AS qty
       FROM days d
       LEFT JOIN orders o
         ON o.tenant_id = $1
        AND o.status NOT IN ('CANCELLED', 'RETURNED')
        AND (o.created_at AT TIME ZONE $3) >= d.day_start
        AND (o.created_at AT TIME ZONE $3) < d.day_start + interval '1 day'
       LEFT JOIN order_items oi
         ON oi.order_id = o.id
        AND oi.tenant_id = $1
        AND oi.product_id = $2
      GROUP BY d.day_start
      ORDER BY d.day_start`,
    [tenantId, productId, tz]
  );

  const series = historyRes.rows.map((r) => ({ day: r.day, qty: Number(r.qty || 0) }));
  const result = computeForecast(series, safeHorizon);

  // Build combined chart data: last 30 days history + forecast horizon
  const recentHistory = series.slice(-30);
  const chart = [
    ...recentHistory.map((p) => ({ day: p.day, actual: p.qty, forecast: null })),
    ...result.forecast.map((f) => ({
      day: f.day,
      actual: null,
      forecast: f.forecast,
      lower: f.lower,
      upper: f.upper,
    })),
  ];

  const daysOfStockLeft = result.dailyRate > 0 ? Math.floor(product.on_hand / result.dailyRate) : null;
  const safetyBuffer = Math.max(product.reorder_level || 0, Math.ceil(result.dailyRate * 5));
  const suggestedReorderQty = Math.max(0, Math.ceil(result.totalForecastDemand + safetyBuffer - product.on_hand));

  return {
    product,
    horizon: safeHorizon,
    timezone: tz,
    lastUpdated: new Date().toISOString(),
    model: result.model,
    coldStart: result.coldStart,
    nonZeroDays: result.nonZeroDays,
    metrics: {
      mae: result.mae,
      mape: result.mape,
      avgDailyDemand: result.dailyRate,
      forecastDemand: result.totalForecastDemand,
      daysOfStockLeft,
      suggestedReorderQty,
    },
    chart,
  };
};

exports.reorderSuggestions = async (tenantId) => {
  const { rows: tzRows } = await query('SELECT timezone FROM tenants WHERE id = $1', [tenantId]);
  const tz = isValidTimezone(tzRows[0]?.timezone) ? tzRows[0].timezone : 'UTC';

  const { rows } = await query(
    `SELECT p.id, p.name, p.sku, p.unit, p.on_hand, p.reorder_level, p.cost_price, p.sell_price,
            COALESCE(s.sold_30d, 0)::int AS sold_30d,
            COALESCE(s.sold_days, 0)::int AS sold_days
       FROM products p
       LEFT JOIN (
         SELECT oi.product_id,
                sum(oi.qty)::int AS sold_30d,
                count(DISTINCT to_char(o.created_at AT TIME ZONE $2, 'YYYY-MM-DD'))::int AS sold_days
           FROM order_items oi
           JOIN orders o ON o.id = oi.order_id AND o.tenant_id = oi.tenant_id
          WHERE o.tenant_id = $1
            AND o.status NOT IN ('CANCELLED', 'RETURNED')
            AND (o.created_at AT TIME ZONE $2) >= date_trunc('day', now() AT TIME ZONE $2) - interval '29 days'
          GROUP BY oi.product_id
       ) s ON s.product_id = p.id
      WHERE p.tenant_id = $1 AND p.status = 'active'
      ORDER BY p.on_hand ASC, p.name ASC`,
    [tenantId, tz]
  );

  const suggestions = rows
    .map((p) => {
      const avgDaily = Number(p.sold_30d || 0) / 30;
      const forecast14d = Math.ceil(avgDaily * 14);
      const daysLeft = avgDaily > 0 ? Math.floor(p.on_hand / avgDaily) : null;
      const safetyStock = Math.max(Number(p.reorder_level || 0), Math.ceil(avgDaily * 7));
      const targetStock = forecast14d + safetyStock;
      const suggestedQty = Math.max(0, targetStock - Number(p.on_hand || 0));
      const coldStart = Number(p.sold_days || 0) < 3;

      let urgency = 'Low';
      if (p.on_hand <= 0 || (daysLeft !== null && daysLeft <= 5)) urgency = 'High';
      else if (p.on_hand <= p.reorder_level || (daysLeft !== null && daysLeft <= 14)) urgency = 'Medium';

      return {
        id: p.id,
        name: p.name,
        sku: p.sku,
        unit: p.unit,
        onHand: Number(p.on_hand || 0),
        reorderLevel: Number(p.reorder_level || 0),
        sold30d: Number(p.sold_30d || 0),
        avgDailyDemand: Number(avgDaily.toFixed(2)),
        forecastDemand14d: forecast14d,
        daysOfStockLeft: daysLeft,
        suggestedReorderQty: suggestedQty,
        estimatedCost: Number((suggestedQty * Number(p.cost_price || 0)).toFixed(2)),
        urgency,
        coldStart,
      };
    })
    .filter((item) => item.suggestedReorderQty > 0 || item.urgency !== 'Low')
    .sort((a, b) => {
      const rank = { High: 0, Medium: 1, Low: 2 };
      if (rank[a.urgency] !== rank[b.urgency]) return rank[a.urgency] - rank[b.urgency];
      const da = a.daysOfStockLeft ?? 9999;
      const db = b.daysOfStockLeft ?? 9999;
      return da - db;
    });

  return {
    generatedAt: new Date().toISOString(),
    totalProductsAnalyzed: rows.length,
    suggestions,
  };
};

exports.anomalies = async (tenantId) => {
  const { rows: largeOrders } = await query(
    `WITH stats AS (
       SELECT avg(total) AS avg_total, stddev_pop(total) AS std_total
         FROM orders
        WHERE tenant_id = $1 AND status NOT IN ('CANCELLED', 'RETURNED')
     )
     SELECT o.id, o.order_no, o.total, o.created_at, c.name AS customer_name,
            ROUND(s.avg_total::numeric, 2) AS avg_total
       FROM orders o
       CROSS JOIN stats s
       LEFT JOIN customers c ON c.id = o.customer_id AND c.tenant_id = o.tenant_id
      WHERE o.tenant_id = $1
        AND o.status NOT IN ('CANCELLED', 'RETURNED')
        AND o.created_at >= now() - interval '30 days'
        AND s.std_total > 0
        AND o.total > (s.avg_total + 2.2 * s.std_total)
      ORDER BY o.total DESC
      LIMIT 5`,
    [tenantId]
  );

  const { rows: stockDrops } = await query(
    `SELECT m.id, m.product_id, p.name AS product_name, p.sku, m.type, m.quantity, m.note, m.created_at
       FROM stock_movements m
       JOIN products p ON p.id = m.product_id AND p.tenant_id = m.tenant_id
      WHERE m.tenant_id = $1
        AND m.type IN ('DAMAGE', 'ADJUSTMENT')
        AND m.quantity <= -10
        AND m.created_at >= now() - interval '30 days'
      ORDER BY m.quantity ASC
      LIMIT 5`,
    [tenantId]
  );

  return {
    largeOrders: largeOrders.map((o) => ({
      id: o.id,
      orderNo: o.order_no,
      total: Number(o.total),
      avgTotal: Number(o.avg_total),
      createdAt: o.created_at,
    })),
    stockDrops: stockDrops.map((m) => ({
      id: m.id,
      productId: m.product_id,
      productName: m.product_name,
      sku: m.sku,
      type: m.type,
      quantity: Number(m.quantity),
      note: m.note,
      createdAt: m.created_at,
    })),
  };
};
