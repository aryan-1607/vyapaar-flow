const { query } = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { isValidTimezone } = require('../../utils/constants');
const { likePattern } = require('../../utils/like');

// N2 + Phase 7: Demand Forecasting & Reorder Suggestions (tenant-scoped statistical engine)
// Candidate models: ETS with weekday seasonality, Holt damped trend, Croston-SBA for
// intermittent demand, seasonal naive and moving average. A holdout backtest picks the
// model with the lowest WAPE and reports MAE / MAPE / sMAPE / MASE, residual-based
// prediction intervals and statistical safety stock.

const MODEL_LABELS = {
  ets_seasonal: 'Damped ETS + weekday seasonality',
  holt_damped: 'Holt damped trend',
  croston_sba: 'Croston-SBA (intermittent demand)',
  seasonal_naive: 'Seasonal naive (weekly)',
  sma: 'Simple Moving Average',
};

const Z80 = 1.2816;
const Z95 = 1.96;

function addDaysIso(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function dayOfWeek(isoDate) {
  return new Date(`${isoDate}T00:00:00Z`).getUTCDay();
}

const sum = (arr) => arr.reduce((a, b) => a + b, 0);
const mean = (arr) => (arr.length ? sum(arr) / arr.length : 0);
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const r1 = (v) => Math.round((Number(v) || 0) * 10) / 10;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function zValue(serviceLevel) {
  const sl = Number(serviceLevel);
  if (!Number.isFinite(sl)) return 1.6449;
  if (sl >= 0.999) return 3.0902;
  if (sl >= 0.99) return 2.3263;
  if (sl >= 0.975) return 1.96;
  if (sl >= 0.95) return 1.6449;
  if (sl >= 0.9) return 1.2816;
  if (sl >= 0.85) return 1.0364;
  if (sl >= 0.8) return 0.8416;
  return 0.6745;
}

function forecastSettings() {
  const lead = Number(process.env.AI_FORECAST_LEAD_TIME_DAYS);
  const service = Number(process.env.AI_FORECAST_SERVICE_LEVEL);
  return {
    leadTimeDays: Number.isFinite(lead) && lead >= 1 ? Math.min(90, Math.round(lead)) : 7,
    serviceLevel: Number.isFinite(service) && service > 0 && service < 1 ? service : 0.95,
  };
}

// z * sigmaDaily * sqrt(leadTime), never below the product's configured reorder level.
function safetyStockFor({ sigmaDaily, leadTimeDays, serviceLevel, reorderLevel = 0 }) {
  const z = zValue(serviceLevel);
  const statistical = Math.ceil(z * Math.max(0, Number(sigmaDaily) || 0) * Math.sqrt(Math.max(1, Number(leadTimeDays) || 1)));
  return Math.max(Math.ceil(Number(reorderLevel) || 0), statistical, 0);
}

// ------------------------------------------------------------------ candidate models
function seasonalFactors(values, dates) {
  const factors = Array(7).fill(1);
  const total = sum(values);
  const avgAll = values.length ? total / values.length : 0;
  if (avgAll <= 0) return factors;
  const dowSums = Array(7).fill(0);
  const dowCounts = Array(7).fill(0);
  dates.forEach((d, i) => {
    const dow = dayOfWeek(d);
    dowSums[dow] += values[i] || 0;
    dowCounts[dow] += 1;
  });
  for (let d = 0; d < 7; d += 1) {
    const avg = dowCounts[d] ? dowSums[d] / dowCounts[d] : avgAll;
    factors[d] = clamp(avg / avgAll, 0.6, 1.5);
  }
  return factors;
}

function fitSma(values, dates, horizonDates) {
  const window = values.slice(-Math.min(14, values.length));
  const base = mean(window);
  const predicted = horizonDates.map(() => Math.max(0, base));
  const sigma = window.length > 1 ? Math.sqrt(mean(window.map((v) => (v - base) ** 2))) : 0;
  return { key: 'sma', predicted, dailyRate: base, sigma };
}

function fitEtsSeasonal(values, dates, horizonDates) {
  if (!values.length) return { key: 'ets_seasonal', predicted: horizonDates.map(() => 0), dailyRate: 0, sigma: 0 };
  const factors = seasonalFactors(values, dates);
  const alphas = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8];
  let best = { alpha: 0.25, sse: Infinity, level: values[0] };
  for (const alpha of alphas) {
    let level = values[0];
    let sse = 0;
    for (let i = 1; i < values.length; i += 1) {
      const pred = level * factors[dayOfWeek(dates[i])];
      sse += (values[i] - pred) ** 2;
      level = alpha * values[i] + (1 - alpha) * level;
    }
    if (sse < best.sse) best = { alpha, sse, level };
  }
  const recentAvg = mean(values.slice(-Math.min(30, values.length)));
  const baseRate = best.level > 0 ? best.level * 0.65 + recentAvg * 0.35 : recentAvg;
  const predicted = horizonDates.map((d) => Math.max(0, baseRate * factors[dayOfWeek(d)]));
  const sigma = values.length > 1 ? Math.sqrt(best.sse / (values.length - 1)) : 0;
  return { key: 'ets_seasonal', predicted, dailyRate: baseRate, sigma };
}

function fitHoltDamped(values, dates, horizonDates) {
  if (!values.length) return { key: 'holt_damped', predicted: horizonDates.map(() => 0), dailyRate: 0, sigma: 0 };
  const alpha = 0.35;
  const beta = 0.1;
  const phi = 0.9;
  let level = values[0];
  let trend = values.length > 1 ? values[1] - values[0] : 0;
  let sse = 0;
  for (let i = 1; i < values.length; i += 1) {
    const pred = level + phi * trend;
    sse += (values[i] - pred) ** 2;
    const newLevel = alpha * values[i] + (1 - alpha) * (level + phi * trend);
    const newTrend = beta * (newLevel - level) + (1 - beta) * phi * trend;
    level = newLevel;
    trend = newTrend;
  }
  let phiSum = 0;
  const predicted = horizonDates.map((_, idx) => {
    const h = idx + 1;
    phiSum += phi ** h;
    return Math.max(0, level + phiSum * trend);
  });
  const sigma = values.length > 1 ? Math.sqrt(sse / (values.length - 1)) : 0;
  return { key: 'holt_damped', predicted, dailyRate: mean(predicted), sigma };
}

function fitCrostonSba(values, dates, horizonDates) {
  const alpha = 0.2;
  let p = 0;
  let q = 1;
  let interval = 1;
  let started = false;
  const residuals = [];
  for (const v of values) {
    if (v > 0) {
      if (!started) {
        p = v;
        q = interval;
        started = true;
      } else {
        p = alpha * v + (1 - alpha) * p;
        q = alpha * interval + (1 - alpha) * q;
      }
      interval = 1;
    } else {
      interval += 1;
    }
    if (started) residuals.push(v - (1 - alpha / 2) * (p / q));
  }
  const rate = started ? (1 - alpha / 2) * (p / q) : 0;
  const predicted = horizonDates.map(() => Math.max(0, rate));
  const sigma = residuals.length > 1 ? Math.sqrt(mean(residuals.map((e) => e * e))) : 0;
  return { key: 'croston_sba', predicted, dailyRate: rate, sigma };
}

function fitSeasonalNaive(values, dates, horizonDates) {
  const byDow = Array.from({ length: 7 }, () => []);
  dates.forEach((d, i) => byDow[dayOfWeek(d)].push(values[i] || 0));
  const recentAvg = mean(values.slice(-Math.min(28, values.length)));
  const dowAvg = byDow.map((arr) => (arr.length ? mean(arr.slice(-4)) : recentAvg));
  const predicted = horizonDates.map((d) => Math.max(0, dowAvg[dayOfWeek(d)]));
  // In-sample residual spread against the same weekday average.
  const errors = [];
  dates.forEach((d, i) => {
    if (i >= 7) errors.push((values[i] || 0) - dowAvg[dayOfWeek(d)]);
  });
  const sigma = errors.length > 1 ? Math.sqrt(mean(errors.map((e) => e * e))) : 0;
  return { key: 'seasonal_naive', predicted, dailyRate: mean(predicted), sigma };
}

function fitModel(key, values, dates, horizonDates) {
  switch (key) {
    case 'sma':
      return fitSma(values, dates, horizonDates);
    case 'holt_damped':
      return fitHoltDamped(values, dates, horizonDates);
    case 'croston_sba':
      return fitCrostonSba(values, dates, horizonDates);
    case 'seasonal_naive':
      return fitSeasonalNaive(values, dates, horizonDates);
    case 'ets_seasonal':
    default:
      return fitEtsSeasonal(values, dates, horizonDates);
  }
}

function scoreFit(predicted, actuals, previousActuals, sigma) {
  const n = actuals.length;
  if (!n) return null;
  let absErr = 0;
  let sqErr = 0;
  let actualSum = 0;
  let pctErr = 0;
  let pctCount = 0;
  let smapeSum = 0;
  let naiveErr = 0;
  let covered = 0;
  for (let i = 0; i < n; i += 1) {
    const a = Number(actuals[i]) || 0;
    const f = Math.max(0, Number(predicted[i]) || 0);
    const err = Math.abs(a - f);
    absErr += err;
    sqErr += (a - f) ** 2;
    actualSum += Math.abs(a);
    const denom = Math.abs(a) + Math.abs(f);
    if (denom > 0) smapeSum += (2 * err) / denom;
    if (a > 0) {
      pctErr += err / a;
      pctCount += 1;
    }
    naiveErr += Math.abs(a - (Number(previousActuals[i]) || 0));
    if (err <= Z80 * Math.max(sigma, 0)) covered += 1;
  }
  const mae = absErr / n;
  const naiveMae = naiveErr / n;
  return {
    mae: r2(mae),
    rmse: r2(Math.sqrt(sqErr / n)),
    mape: pctCount > 0 ? r1((pctErr / pctCount) * 100) : null,
    smape: r1((smapeSum / n) * 100),
    mase: naiveMae > 0 ? r2(mae / naiveMae) : null,
    wape: actualSum > 0 ? r2(absErr / actualSum) : null,
    coverage: r2(covered / n),
    naive_mae: r2(naiveMae),
    _absErr: absErr,
    _actualSum: actualSum,
    _mae: mae,
  };
}

function pickCandidates({ values, nonZeroDays, totalSold }) {
  if (totalSold <= 0) return ['sma'];
  const adi = nonZeroDays > 0 ? values.length / nonZeroDays : Infinity;
  const intermittent = nonZeroDays / Math.max(1, values.length) < 0.35 || adi >= 2.5;
  if (intermittent) return ['croston_sba', 'sma', 'ets_seasonal'];
  return ['ets_seasonal', 'holt_damped', 'seasonal_naive', 'sma'];
}

function computeForecast(series, horizonDays) {
  // series: [{ day: 'YYYY-MM-DD', qty: number }] sorted oldest -> newest
  const values = series.map((p) => Number(p.qty || 0));
  const dates = series.map((p) => p.day);
  const n = values.length;
  const nonZeroDays = values.filter((v) => v > 0).length;
  const totalSold = sum(values);
  const coldStart = nonZeroDays < 5 || totalSold < 5;
  const adi = nonZeroDays > 0 ? n / nonZeroDays : null;
  const intermittent = !coldStart && (nonZeroDays / Math.max(1, n) < 0.35 || adi >= 2.5);

  const lastDay = n ? dates[n - 1] : new Date().toISOString().slice(0, 10);
  const horizonDates = Array.from({ length: horizonDays }, (_, i) => addDaysIso(lastDay, i + 1));

  const candidateKeys = coldStart ? ['sma'] : pickCandidates({ values, nonZeroDays, totalSold });
  // No backtest is run for cold-start products, so report 0 holdout days actually used.
  const holdoutDays = coldStart ? 0 : n >= 28 ? 14 : n >= 14 ? 7 : 0;
  const trainLen = holdoutDays ? n - holdoutDays : n;

  let backtestCandidates = [];
  let selectedKey = coldStart ? 'sma' : intermittent ? 'croston_sba' : 'ets_seasonal';
  let selectedMetrics = null;

  if (!coldStart && holdoutDays > 0) {
    const trainValues = values.slice(0, trainLen);
    const trainDates = dates.slice(0, trainLen);
    const holdDates = dates.slice(trainLen);
    const actuals = values.slice(trainLen);
    const previousActuals = actuals.map((_, i) => (i === 0 ? values[trainLen - 1] : actuals[i - 1]));

    backtestCandidates = candidateKeys
      .map((key) => {
        const fit = fitModel(key, trainValues, trainDates, holdDates);
        const m = scoreFit(fit.predicted, actuals, previousActuals, fit.sigma);
        if (!m) return null;
        const score = m.wape !== null ? m.wape : m.mape !== null ? m.mape / 100 : m._mae;
        return {
          model: key,
          label: MODEL_LABELS[key],
          score,
          mae: m.mae,
          rmse: m.rmse,
          mape: m.mape,
          smape: m.smape,
          mase: m.mase,
          wape: m.wape,
          coverage: m.coverage,
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.score - b.score || candidateKeys.indexOf(a.model) - candidateKeys.indexOf(b.model));

    if (backtestCandidates.length) {
      selectedKey = backtestCandidates[0].model;
      selectedMetrics = backtestCandidates[0];
    }
  }

  const finalFit = fitModel(selectedKey, values, dates, horizonDates);
  const sigma = Math.max(
    selectedMetrics ? Number(selectedMetrics.rmse) || 0 : 0,
    Number(finalFit.sigma) || 0,
    totalSold > 0 ? 0.5 : 0.25
  );

  const forecast = [];
  let totalDemand = 0;
  horizonDates.forEach((day, idx) => {
    const h = idx + 1;
    const predicted = Math.max(0, r1(finalFit.predicted[idx]));
    const widen = Math.sqrt(1 + 0.08 * (h - 1));
    const band = Z80 * sigma * widen;
    const band95 = Z95 * sigma * widen;
    totalDemand += predicted;
    forecast.push({
      day,
      forecast: predicted,
      lower: r1(Math.max(0, predicted - band)),
      upper: r1(predicted + band),
      lower95: r1(Math.max(0, predicted - band95)),
      upper95: r1(predicted + band95),
    });
  });

  const label = coldStart ? 'Simple Moving Average (Cold Start)' : MODEL_LABELS[selectedKey];
  const candidatesOut = backtestCandidates.map(({ score, ...rest }) => ({
    ...rest,
    selected: rest.model === selectedKey,
  }));

  return {
    model: label,
    model_key: coldStart ? 'sma_cold_start' : selectedKey,
    coldStart,
    nonZeroDays,
    totalSold,
    intermittency: { adi: adi === null ? null : r2(adi), intermittent },
    dailyRate: r2(finalFit.dailyRate ?? mean(finalFit.predicted)),
    totalForecastDemand: Math.round(totalDemand),
    mae: selectedMetrics ? selectedMetrics.mae : null,
    mape: selectedMetrics ? selectedMetrics.mape : null,
    smape: selectedMetrics ? selectedMetrics.smape : null,
    mase: selectedMetrics ? selectedMetrics.mase : null,
    wape: selectedMetrics ? selectedMetrics.wape : null,
    rmse: selectedMetrics ? selectedMetrics.rmse : null,
    sigma: r2(sigma),
    interval: { level: 0.8, method: 'holdout_residual', horizon_widening: 0.08 },
    holdoutDays,
    backtest: {
      trainDays: trainLen,
      holdoutDays,
      selected: coldStart ? null : selectedKey,
      naive_mae: selectedMetrics ? selectedMetrics.naive_mae : null,
      candidates: candidatesOut,
    },
    forecast,
  };
}

// ------------------------------------------------------------------ data access
function historyQuery() {
  return `WITH days AS (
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
      ORDER BY d.day_start`;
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

  const historyRes = await query(historyQuery(), [tenantId, productId, tz]);
  const series = historyRes.rows.map((r) => ({ day: r.day, qty: Number(r.qty || 0) }));
  const result = computeForecast(series, safeHorizon);
  const { leadTimeDays, serviceLevel } = forecastSettings();

  // Build combined chart data: last 30 days history + forecast horizon
  const recentHistory = series.slice(-30);
  const chart = [
    ...recentHistory.map((p) => ({ day: p.day, actual: p.qty, forecast: null, lower: null, upper: null, lower95: null, upper95: null })),
    ...result.forecast.map((f) => ({
      day: f.day,
      actual: null,
      forecast: f.forecast,
      lower: f.lower,
      upper: f.upper,
      lower95: f.lower95,
      upper95: f.upper95,
    })),
  ];

  const daysOfStockLeft = result.dailyRate > 0 ? Math.floor(Number(product.on_hand || 0) / result.dailyRate) : null;
  // Cold-start / no-history products use the configured reorder level as their buffer.
  const safetyStock = result.coldStart
    ? Math.max(Math.ceil(Number(product.reorder_level || 0)), Math.ceil(result.dailyRate * 7))
    : safetyStockFor({
        sigmaDaily: result.sigma,
        leadTimeDays,
        serviceLevel,
        reorderLevel: product.reorder_level,
      });
  const suggestedReorderQty = Math.max(
    0,
    Math.ceil(result.totalForecastDemand + safetyStock - Number(product.on_hand || 0))
  );

  return {
    product,
    horizon: safeHorizon,
    timezone: tz,
    lastUpdated: new Date().toISOString(),
    model: result.model,
    modelKey: result.model_key,
    coldStart: result.coldStart,
    nonZeroDays: result.nonZeroDays,
    interval: result.interval,
    backtest: result.backtest,
    safetyStock,
    leadTimeDays,
    serviceLevel,
    metrics: {
      mae: result.mae,
      mape: result.mape,
      smape: result.smape,
      mase: result.mase,
      wape: result.wape,
      rmse: result.rmse,
      sigmaDaily: result.sigma,
      avgDailyDemand: result.dailyRate,
      forecastDemand: result.totalForecastDemand,
      daysOfStockLeft,
      suggestedReorderQty,
      safetyStock,
      leadTimeDays,
      serviceLevel,
    },
    chart,
  };
};

exports.reorderSuggestions = async (tenantId) => {
  const { rows: tzRows } = await query('SELECT timezone FROM tenants WHERE id = $1', [tenantId]);
  const tz = isValidTimezone(tzRows[0]?.timezone) ? tzRows[0].timezone : 'UTC';
  const { leadTimeDays, serviceLevel } = forecastSettings();

  // Recent 30-day sold quantities per product (kept for display / compatibility).
  const soldRes = await query(
    `SELECT oi.product_id, sum(oi.qty)::int AS sold_30d
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id AND o.tenant_id = oi.tenant_id
      WHERE o.tenant_id = $1
        AND o.status NOT IN ('CANCELLED', 'RETURNED')
        AND (o.created_at AT TIME ZONE $2) >= date_trunc('day', now() AT TIME ZONE $2) - interval '29 days'
      GROUP BY oi.product_id`,
    [tenantId, tz]
  );
  const sold30dByProduct = new Map(soldRes.rows.map((r) => [r.product_id, Number(r.sold_30d || 0)]));

  const [productsRes, daysRes, dailyRes] = await Promise.all([
    query(
      `SELECT p.id, p.name, p.sku, p.unit, p.on_hand, p.reorder_level, p.cost_price, p.sell_price
         FROM products p
        WHERE p.tenant_id = $1 AND p.status = 'active'
        ORDER BY p.on_hand ASC, p.name ASC`,
      [tenantId]
    ),
    query(
      `SELECT to_char(gs::date, 'YYYY-MM-DD') AS day
         FROM generate_series(
           (date_trunc('day', now() AT TIME ZONE $1) - interval '119 days')::date,
           (date_trunc('day', now() AT TIME ZONE $1))::date,
           interval '1 day'
         ) AS gs`,
      [tz]
    ),
    query(
      `SELECT oi.product_id, to_char((o.created_at AT TIME ZONE $2)::date, 'YYYY-MM-DD') AS day,
              sum(oi.qty)::int AS qty
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id AND o.tenant_id = oi.tenant_id
        WHERE o.tenant_id = $1
          AND o.status NOT IN ('CANCELLED', 'RETURNED')
          AND (o.created_at AT TIME ZONE $2) >= date_trunc('day', now() AT TIME ZONE $2) - interval '119 days'
        GROUP BY oi.product_id, (o.created_at AT TIME ZONE $2)::date`,
      [tenantId, tz]
    ),
  ]);

  const dayList = daysRes.rows.map((r) => r.day);
  const dailyByProduct = new Map();
  for (const row of dailyRes.rows) {
    if (!dailyByProduct.has(row.product_id)) dailyByProduct.set(row.product_id, new Map());
    dailyByProduct.get(row.product_id).set(row.day, Number(row.qty || 0));
  }

  const suggestions = productsRes.rows
    .map((p) => {
      const dayQty = dailyByProduct.get(p.id);
      const series = dayList.map((day) => ({ day, qty: dayQty ? dayQty.get(day) || 0 : 0 }));
      const fc = computeForecast(series, 14);
      const onHand = Number(p.on_hand || 0);
      const reorderLevel = Number(p.reorder_level || 0);
      const avgDaily = fc.dailyRate;
      const forecast14d = fc.totalForecastDemand;
      const daysLeft = avgDaily > 0 ? Math.floor(onHand / avgDaily) : null;
      const safetyStock = fc.coldStart
        ? Math.max(Math.ceil(reorderLevel), Math.ceil(avgDaily * leadTimeDays))
        : safetyStockFor({ sigmaDaily: fc.sigma, leadTimeDays, serviceLevel, reorderLevel });
      const suggestedQty = Math.max(0, Math.ceil(forecast14d + safetyStock - onHand));
      const coldStart = fc.coldStart;

      let urgency = 'Low';
      if (onHand <= 0 || (daysLeft !== null && daysLeft <= 5)) urgency = 'High';
      else if (onHand <= reorderLevel || (daysLeft !== null && daysLeft <= 14)) urgency = 'Medium';

      return {
        id: p.id,
        name: p.name,
        sku: p.sku,
        unit: p.unit,
        onHand,
        reorderLevel,
        sold30d: sold30dByProduct.get(p.id) || 0,
        avgDailyDemand: avgDaily,
        forecastDemand14d: forecast14d,
        daysOfStockLeft: daysLeft,
        safetyStock,
        suggestedReorderQty: suggestedQty,
        estimatedCost: r2(suggestedQty * Number(p.cost_price || 0)),
        urgency,
        coldStart,
        model: fc.model,
        modelKey: fc.model_key,
        wape: fc.wape,
        sigmaDaily: fc.sigma,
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
    totalProductsAnalyzed: productsRes.rows.length,
    leadTimeDays,
    serviceLevel,
    method: 'Backtest-selected demand forecast over 14 days + statistical safety stock (service level x demand sigma x sqrt(lead time)).',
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

  const largeOrdersOut = largeOrders.map((o) => ({
    id: o.id,
    orderNo: o.order_no,
    total: Number(o.total),
    avgTotal: Number(o.avg_total),
    customerName: o.customer_name || null,
    createdAt: o.created_at,
  }));
  const stockDropsOut = stockDrops.map((m) => ({
    id: m.id,
    productId: m.product_id,
    productName: m.product_name,
    sku: m.sku,
    type: m.type,
    quantity: Number(m.quantity),
    note: m.note,
    createdAt: m.created_at,
  }));

  let narrative;
  if (!largeOrdersOut.length && !stockDropsOut.length) {
    narrative = 'No anomalies detected in the last 30 days: no unusually large orders and no large stock drops.';
  } else {
    const parts = [];
    if (largeOrdersOut.length) {
      parts.push(
        `${largeOrdersOut.length} unusually large order${largeOrdersOut.length === 1 ? '' : 's'}: ` +
          largeOrdersOut
            .slice(0, 3)
            .map((o) => `${o.orderNo} at ${formatInr(o.total)} (average order ${formatInr(o.avgTotal)})`)
            .join('; ')
      );
    }
    if (stockDropsOut.length) {
      parts.push(
        `${stockDropsOut.length} large stock drop${stockDropsOut.length === 1 ? '' : 's'}: ` +
          stockDropsOut
            .slice(0, 3)
            .map((m) => `${m.productName} (${m.quantity} units, ${m.type}${m.note ? ` — ${m.note}` : ''})`)
            .join('; ')
      );
    }
    narrative = `In the last 30 days the anomaly scan flagged ${parts.join('; ')}.`;
  }

  return {
    largeOrders: largeOrdersOut,
    stockDrops: stockDropsOut,
    narrative,
  };
};

function formatInr(value) {
  const v = Number(value || 0);
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(v);
  } catch {
    return `₹${v}`;
  }
}

exports._internal = {
  computeForecast,
  fitModel,
  scoreFit,
  safetyStockFor,
  zValue,
  forecastSettings,
  MODEL_LABELS,
};
