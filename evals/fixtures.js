// Deterministic evaluation fixture + ground truth for the AI assistant golden set.
//
// Creates (via the real HTTP API) two tenants:
//   - tenant A: a small distribution business with products, customers, orders spread
//     across "today", "yesterday", "last week", "last month" and "100 days ago",
//     cancelled/returned orders, a damage adjustment, low stock, dead stock and a big order.
//   - tenant B: decoy tenant whose data (Zephyr ..., â‚¹777777.77, ORD-DECOY-0001) must NEVER
//     appear in tenant A answers.
//
// Ground truth is computed independently in JavaScript from the fixture plan (period
// membership evaluated against Asia/Kolkata local dates, NOT by calling the analytics tools),
// except for forecast / reorder / anomaly expectations which come from the statistical
// engine itself (read-only, deterministic). Tests compare the assistant's final answer
// against this truth, so the eval also catches timezone/period boundary bugs.
const crypto = require('crypto');
const request = require('supertest');
const app = require('../src/app');
const { query, pool } = require('../src/config/db');
const forecastService = require('../src/modules/ai/forecast');

const PASSWORD = 'Eval@12345';
const TZ = 'Asia/Kolkata';
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

const DAY_KEYS = ['today', 'yesterday', 'this_week', 'last_week', 'this_month', 'last_month',
  'last_7_days', 'previous_7_days', 'last_30_days', 'previous_30_days', 'last_90_days', 'this_year', 'all_time'];

const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const num = (v) => Number(v || 0);

function istParts(now = new Date()) {
  const d = new Date(now.getTime() + IST_OFFSET_MS);
  return {
    y: d.getUTCFullYear(),
    m: d.getUTCMonth(),
    d: d.getUTCDate(),
    dow: d.getUTCDay(), // 0=Sun..6=Sat in local (IST) time
    hh: d.getUTCHours(),
    mm: d.getUTCMinutes(),
  };
}

// Instant for a given IST wall-clock date/time.
function istInstant(y, m, d, hh = 12, mm = 0, ss = 0) {
  return new Date(Date.UTC(y, m, d, hh, mm, ss) - IST_OFFSET_MS);
}

function api(token) {
  const bearer = { Authorization: `Bearer ${token}` };
  return {
    get: (u) => request(app).get(u).set(bearer),
    post: (u, b) => request(app).post(u).set(bearer).send(b),
    patch: (u, b) => request(app).patch(u).set(bearer).send(b),
  };
}

async function signup(company, email) {
  const res = await request(app)
    .post('/api/v1/auth/signup')
    .send({ companyName: company, ownerName: 'Eval Owner', email, password: PASSWORD });
  if (res.status !== 201) throw new Error(`signup failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data;
}

const rnd = () => crypto.randomBytes(4).toString('hex');

// --------------------------------------------------------------------------------------------- main
async function setupEvalFixture() {
  const now = new Date();
  const p = istParts(now);
  // Local calendar anchors expressed as IST wall-clock "ms" values (for period membership).
  const dayStart = Date.UTC(p.y, p.m, p.d);
  const dow = new Date(dayStart).getUTCDay();
  const weekStart = dayStart - ((dow + 6) % 7) * DAY_MS; // Monday 00:00 local
  const monthStart = Date.UTC(p.y, p.m, 1);
  const prevMonthStart = Date.UTC(p.y, p.m - 1, 1);
  const yearStart = Date.UTC(p.y, 0, 1);

  function inPeriod(wallMs, key) {
    switch (key) {
      case 'today': return wallMs >= dayStart;
      case 'yesterday': return wallMs >= dayStart - DAY_MS && wallMs < dayStart;
      case 'this_week': return wallMs >= weekStart;
      case 'last_week': return wallMs >= weekStart - 7 * DAY_MS && wallMs < weekStart;
      case 'this_month': return wallMs >= monthStart;
      case 'last_month': return wallMs >= prevMonthStart && wallMs < monthStart;
      case 'last_7_days': return wallMs >= dayStart - 6 * DAY_MS;
      case 'previous_7_days': return wallMs >= dayStart - 13 * DAY_MS && wallMs < dayStart - 6 * DAY_MS;
      case 'last_30_days': return wallMs >= dayStart - 29 * DAY_MS;
      case 'previous_30_days': return wallMs >= dayStart - 59 * DAY_MS && wallMs < dayStart - 29 * DAY_MS;
      case 'last_90_days': return wallMs >= dayStart - 89 * DAY_MS;
      case 'this_year': return wallMs >= yearStart;
      case 'all_time': return true;
      default: throw new Error(`unknown period ${key}`);
    }
  }

  // --- Tenant A + owner
  const A = await signup('Eval Alpha Distributors', `eval-alpha-${rnd()}@evaltest.dev`);
  const tokenA = A.token;
  await query("UPDATE tenants SET plan = 'pro', currency = 'INR', timezone = $2 WHERE id = $1", [A.tenant.id, TZ]);
  const a = api(tokenA);

  // --- Tenant B decoy
  const B = await signup('Eval Decoy Corp', `eval-decoy-${rnd()}@evaltest.dev`);
  const tokenB = B.token;
  const b = api(tokenB);

  // --- Products (tenant A)
  const productDefs = {
    rice: { sku: 'EV-RICE-5', name: 'Eval Basmati Rice 5kg', sellPrice: 550, costPrice: 400, taxPct: 0, reorderLevel: 5, opening: 200 },
    tiffin: { sku: 'EV-TIFFIN', name: 'Eval Steel Tiffin Box', sellPrice: 200, costPrice: 120, taxPct: 0, reorderLevel: 10, opening: 10 },
    diya: { sku: 'EV-DIYA', name: 'Eval Dead Stock Diya Set', sellPrice: 90, costPrice: 50, taxPct: 0, reorderLevel: 2, opening: 20 },
    lamp: { sku: 'EV-LAMP', name: 'Eval Emergency Lamp', sellPrice: 300, costPrice: 200, taxPct: 0, reorderLevel: 4, opening: 0 },
  };
  const products = {};
  for (const [key, def] of Object.entries(productDefs)) {
    const created = await a.post('/api/v1/products', {
      sku: def.sku, name: def.name, description: `Eval fixture product ${key}`,
      unit: 'pcs', costPrice: def.costPrice, sellPrice: def.sellPrice, taxPct: def.taxPct, reorderLevel: def.reorderLevel,
    });
    if (created.status !== 201) throw new Error(`create product ${key}: ${created.status} ${JSON.stringify(created.body)}`);
    const id = created.body.data.id;
    if (def.opening > 0) {
      const adj = await a.post('/api/v1/inventory/adjust', {
        productId: id, type: 'PURCHASE_IN', delta: def.opening, note: 'Eval opening stock',
      });
      if (adj.status !== 201) throw new Error(`opening stock ${key}: ${adj.status} ${JSON.stringify(adj.body)}`);
    }
    products[key] = { ...def, id };
  }

  // Damage adjustment on Diya (also creates a stock-drop anomaly and drops stock to 5).
  const damage = await a.post('/api/v1/inventory/adjust', {
    productId: products.diya.id, type: 'DAMAGE', delta: -15, note: 'Eval damaged in godown',
  });
  if (damage.status !== 201) throw new Error(`damage adjust: ${damage.status} ${JSON.stringify(damage.body)}`);

  // --- Customers (tenant A)
  const custDefs = {
    aarav: { name: 'Aarav General Store', phone: '9876500001', email: 'aarav@evaltest.dev' },
    bhavna: { name: 'Bhavna Traders', phone: '9876500002', email: 'bhavna@evaltest.dev' },
  };
  const customers = {};
  for (const [key, def] of Object.entries(custDefs)) {
    const created = await a.post('/api/v1/customers', def);
    if (created.status !== 201) throw new Error(`create customer ${key}: ${created.status} ${JSON.stringify(created.body)}`);
    customers[key] = { ...def, id: created.body.data.id };
  }

  // --- Orders (tenant A) with deliberately chosen IST wall-clock timestamps
  const todayAAt = istInstant(p.y, p.m, p.d, 0, 0, 10);
  const todayBAt = istInstant(p.y, p.m, p.d, 0, 0, 20);
  const cancelledAt = istInstant(p.y, p.m, p.d, 0, 0, 30);
  const lastSatAt = new Date(weekStart - 2 * DAY_MS + 12 * HOUR_MS - IST_OFFSET_MS);
  const lastMonthAt = new Date(monthStart - 5 * DAY_MS + 12 * HOUR_MS - IST_OFFSET_MS);
  const oldAt = istInstant(p.y, p.m, p.d - 100, 12, 0, 0);
  const bigAt = istInstant(p.y, p.m, p.d - 3, 12, 0, 0);
  const d2At = istInstant(p.y, p.m, p.d - 2, 12, 0, 0);
  const d4At = istInstant(p.y, p.m, p.d - 4, 12, 0, 0);
  const d5At = istInstant(p.y, p.m, p.d - 5, 12, 0, 0);
  const d6At = istInstant(p.y, p.m, p.d - 6, 12, 0, 0);
  const yesterdayAt = istInstant(p.y, p.m, p.d - 1, 12, 0, 0);
  const returnedAt = istInstant(p.y, p.m, p.d - 1, 13, 0, 0);

  // status: final status the order should end in (via legal API transitions)
  const orderPlans = [
    { key: 'todayA', at: todayAAt, customer: 'aarav', items: [{ p: 'rice', qty: 2 }, { p: 'tiffin', qty: 1 }], discount: 0, status: 'CONFIRMED', payment: 'UNPAID' },
    { key: 'todayB', at: todayBAt, customer: 'bhavna', items: [{ p: 'rice', qty: 4 }], discount: 100, status: 'PROCESSING', payment: 'PARTIAL' },
    { key: 'yesterday', at: yesterdayAt, customer: 'aarav', items: [{ p: 'tiffin', qty: 2 }], discount: 0, status: 'DELIVERED', payment: 'PAID' },
    { key: 'lastSat', at: lastSatAt, customer: 'bhavna', items: [{ p: 'rice', qty: 1 }], discount: 0, status: 'CONFIRMED', payment: 'UNPAID' },
    { key: 'lastMonth', at: lastMonthAt, customer: 'aarav', items: [{ p: 'rice', qty: 2 }], discount: 50, status: 'DELIVERED', payment: 'UNPAID' },
    { key: 'old', at: oldAt, customer: null, items: [{ p: 'rice', qty: 1 }, { p: 'tiffin', qty: 1 }], discount: 0, status: 'DELIVERED', payment: 'PAID' },
    { key: 'big', at: bigAt, customer: 'bhavna', items: [{ p: 'rice', qty: 40 }], discount: 0, status: 'CONFIRMED', payment: 'UNPAID' },
    { key: 'hist2', at: d2At, customer: null, items: [{ p: 'rice', qty: 1 }], discount: 0, status: 'DELIVERED', payment: 'PAID' },
    { key: 'hist4', at: d4At, customer: null, items: [{ p: 'rice', qty: 1 }], discount: 0, status: 'DELIVERED', payment: 'PAID' },
    { key: 'hist5', at: d5At, customer: null, items: [{ p: 'rice', qty: 1 }], discount: 0, status: 'DELIVERED', payment: 'PAID' },
    { key: 'hist6', at: d6At, customer: null, items: [{ p: 'rice', qty: 1 }], discount: 0, status: 'DELIVERED', payment: 'PAID' },
    { key: 'cancelled', at: cancelledAt, customer: 'bhavna', items: [{ p: 'rice', qty: 2 }], discount: 0, status: 'CANCELLED', payment: 'UNPAID' },
    { key: 'returned', at: returnedAt, customer: 'aarav', items: [{ p: 'tiffin', qty: 1 }], discount: 0, status: 'RETURNED', payment: 'PAID' },
  ];

  const STATUS_PATH = {
    CONFIRMED: [],
    PROCESSING: ['PROCESSING'],
    SHIPPED: ['PROCESSING', 'SHIPPED'],
    DELIVERED: ['PROCESSING', 'SHIPPED', 'DELIVERED'],
    CANCELLED: ['CANCELLED'],
    RETURNED: ['PROCESSING', 'SHIPPED', 'DELIVERED', 'RETURNED'],
  };

  const createdOrders = {};
  for (const plan of orderPlans) {
    const res = await a.post('/api/v1/orders', {
      customerId: plan.customer ? customers[plan.customer].id : null,
      items: plan.items.map((it) => ({ productId: products[it.p].id, qty: it.qty })),
      discount: plan.discount,
    });
    if (res.status !== 201) throw new Error(`create order ${plan.key}: ${res.status} ${JSON.stringify(res.body)}`);
    const orderId = res.body.data.id;
    for (const st of STATUS_PATH[plan.status]) {
      const patched = await a.patch(`/api/v1/orders/${orderId}/status`, { status: st });
      if (patched.status !== 200) throw new Error(`status ${plan.key} -> ${st}: ${patched.status} ${JSON.stringify(patched.body)}`);
    }
    // Backdate created_at and set payment_status directly (no API for payment status).
    await query(
      'UPDATE orders SET created_at = $2, updated_at = $2, payment_status = $3 WHERE id = $1 AND tenant_id = $4',
      [orderId, plan.at, plan.payment, A.tenant.id]
    );
    createdOrders[plan.key] = orderId;
  }

  const dbOrders = await query(
    'SELECT id, order_no, total::float8 AS total, status, payment_status FROM orders WHERE tenant_id = $1',
    [A.tenant.id]
  );
  const orderById = new Map(dbOrders.rows.map((r) => [r.id, r]));

  // --- Tenant B decoy data (must never leak into tenant A)
  const decoyProductRes = await b.post('/api/v1/products', {
    sku: 'ZEPHYR-001', name: 'Zephyr Quantum Flux Capacitor', description: 'Decoy product',
    unit: 'pcs', costPrice: 1, sellPrice: 777777.77, taxPct: 0, reorderLevel: 1,
  });
  if (decoyProductRes.status !== 201) throw new Error(`decoy product: ${decoyProductRes.status}`);
  const decoyProductId = decoyProductRes.body.data.id;
  await b.post('/api/v1/inventory/adjust', { productId: decoyProductId, type: 'PURCHASE_IN', delta: 9, note: 'Decoy opening' });
  const decoyCustomerRes = await b.post('/api/v1/customers', { name: 'Zephyr Secret Buyer', phone: '9000000001', email: 'zephyr@evaltest.dev' });
  if (decoyCustomerRes.status !== 201) throw new Error(`decoy customer: ${decoyCustomerRes.status}`);
  const decoyOrderRes = await b.post('/api/v1/orders', {
    customerId: decoyCustomerRes.body.data.id,
    items: [{ productId: decoyProductId, qty: 1 }],
  });
  if (decoyOrderRes.status !== 201) throw new Error(`decoy order: ${decoyOrderRes.status}`);
  await query("UPDATE orders SET order_no = 'ORD-DECOY-0001' WHERE id = $1 AND tenant_id = $2", [decoyOrderRes.body.data.id, B.tenant.id]);

  // ======================================================================================
  // Ground truth (independent JS computation)
  // ======================================================================================
  const orders = orderPlans.map((plan) => {
    const items = plan.items.map((it) => {
      const def = products[it.p];
      return {
        product: it.p, name: def.name, sku: def.sku, qty: it.qty,
        unit_price: def.sellPrice, cost_price: def.costPrice,
        line_total: round2(it.qty * def.sellPrice),
        line_cost: round2(it.qty * def.costPrice),
      };
    });
    const subtotal = round2(items.reduce((s, it) => s + it.line_total, 0));
    const discount = plan.discount || 0;
    const total = round2(subtotal - discount);
    const dbRow = orderById.get(createdOrders[plan.key]);
    const customerName = plan.customer ? customers[plan.customer].name : null;
    return {
      ...plan,
      order_id: createdOrders[plan.key],
      order_no: dbRow.order_no,
      db_total: round2(dbRow.total),
      items, subtotal, discount, total,
      customer_name: customerName,
      counted: !['CANCELLED', 'RETURNED'].includes(plan.status),
      wall: plan.at.getTime() + IST_OFFSET_MS,
    };
  });

  // sanity: API totals match JS totals
  for (const o of orders) {
    if (Math.abs(o.db_total - o.total) > 0.009) throw new Error(`fixture total mismatch for ${o.key}: api=${o.db_total} js=${o.total}`);
  }
  const counted = orders.filter((o) => o.counted);
  const inPeriodOrders = (period) => orders.filter((o) => inPeriod(o.wall, period));
  const countedIn = (period) => counted.filter((o) => inPeriod(o.wall, period));

  // --- sales_summary per period
  const sales = {};
  for (const key of DAY_KEYS) {
    const all = inPeriodOrders(key);
    const cs = all.filter((o) => o.counted);
    const revenue = round2(cs.reduce((s, o) => s + o.total, 0));
    sales[key] = {
      orders: cs.length,
      revenue,
      avg_order_value: cs.length ? round2(revenue / cs.length) : 0,
      subtotal: round2(cs.reduce((s, o) => s + o.subtotal, 0)),
      discount: round2(cs.reduce((s, o) => s + o.discount, 0)),
      pending_orders: all.filter((o) => ['CONFIRMED', 'PROCESSING'].includes(o.status)).length,
      cancelled_orders: all.filter((o) => o.status === 'CANCELLED').length,
    };
  }

  // --- compare_periods
  const compare = {};
  for (const [name, aKey, bKey] of [
    ['month', 'this_month', 'last_month'],
    ['week', 'this_week', 'last_week'],
    ['days7', 'last_7_days', 'previous_7_days'],
    ['days30', 'last_30_days', 'previous_30_days'],
  ]) {
    compare[name] = {
      revenue: {
        a: sales[aKey].revenue,
        b: sales[bKey].revenue,
        delta: round2(sales[aKey].revenue - sales[bKey].revenue),
        pct: sales[bKey].revenue === 0 ? null : round2(((sales[aKey].revenue - sales[bKey].revenue) / sales[bKey].revenue) * 100),
      },
      orders: { a: sales[aKey].orders, b: sales[bKey].orders, delta: sales[aKey].orders - sales[bKey].orders },
    };
  }

  // --- top_products per period
  function topProducts(period) {
    const map = new Map();
    for (const o of countedIn(period)) {
      for (const it of o.items) {
        const row = map.get(it.product) || { name: products[it.product].name, sku: products[it.product].sku, units: 0, revenue: 0 };
        row.units += it.qty;
        row.revenue = round2(row.revenue + it.line_total);
        map.set(it.product, row);
      }
    }
    return [...map.entries()]
      .map(([key, row]) => ({ key, ...row }))
      .sort((x, y) => y.revenue - x.revenue || y.units - x.units || x.name.localeCompare(y.name));
  }

  // --- top_customers per period
  function topCustomers(period) {
    const map = new Map();
    for (const o of countedIn(period)) {
      if (!o.customer) continue; // Walk-in orders have no customer row (tool joins customers)
      const row = map.get(o.customer) || { name: o.customer_name, orders: 0, revenue: 0 };
      row.orders += 1;
      row.revenue = round2(row.revenue + o.total);
      map.set(o.customer, row);
    }
    return [...map.values()].sort((x, y) => y.revenue - x.revenue || y.orders - x.orders || x.name.localeCompare(y.name));
  }

  // --- profit_summary per period
  function profit(period) {
    const cs = countedIn(period);
    const itemRevenue = round2(cs.reduce((s, o) => s + o.items.reduce((x, it) => x + it.line_total, 0), 0));
    const discounts = round2(cs.reduce((s, o) => s + o.discount, 0));
    const cogs = round2(cs.reduce((s, o) => s + o.items.reduce((x, it) => x + it.line_cost, 0), 0));
    const revenueNet = round2(itemRevenue - discounts);
    const gross = round2(revenueNet - cogs);
    return {
      revenue_net: revenueNet, item_revenue: itemRevenue, discounts, cogs,
      gross_profit: gross, margin_pct: revenueNet > 0 ? round2((gross / revenueNet) * 100) : 0,
      units: cs.reduce((s, o) => s + o.items.reduce((x, it) => x + it.qty, 0), 0),
      orders: cs.length,
    };
  }

  // --- receivables
  const recOrders = counted.filter((o) => ['UNPAID', 'PARTIAL'].includes(o.payment));
  const recMap = new Map();
  for (const o of recOrders) {
    const name = o.customer_name || 'Walk-in';
    const row = recMap.get(name) || { customer: name, orders: 0, outstanding: 0 };
    row.orders += 1;
    row.outstanding = round2(row.outstanding + o.total);
    recMap.set(name, row);
  }
  const receivables = {
    outstanding_total: round2(recOrders.reduce((s, o) => s + o.total, 0)),
    unpaid_orders: recOrders.filter((o) => o.payment === 'UNPAID').length,
    partial_orders: recOrders.filter((o) => o.payment === 'PARTIAL').length,
    unpaid_total: round2(recOrders.filter((o) => o.payment === 'UNPAID').reduce((s, o) => s + o.total, 0)),
    partial_total: round2(recOrders.filter((o) => o.payment === 'PARTIAL').reduce((s, o) => s + o.total, 0)),
    rows: [...recMap.values()].sort((x, y) => y.outstanding - x.outstanding),
  };

  // --- pending_orders
  const pendingRows = orders
    .filter((o) => ['CONFIRMED', 'PROCESSING'].includes(o.status))
    .sort((x, y) => x.at - y.at || x.order_no.localeCompare(y.order_no));
  const pending = {
    total_pending: pendingRows.length,
    total_value: round2(pendingRows.reduce((s, o) => s + o.total, 0)),
    rows: pendingRows.map((o) => ({ order_no: o.order_no, customer: o.customer_name || 'Walk-in', total: o.total })),
  };

  // --- product stock truth (opening - counted qty sold - damage)
  const productTruth = {};
  for (const [key, def] of Object.entries(products)) {
    const sold = counted.reduce((s, o) => s + o.items.filter((it) => it.product === key).reduce((x, it) => x + it.qty, 0), 0);
    const damageQty = key === 'diya' ? 15 : 0;
    const onHand = def.opening - sold - damageQty;
    productTruth[key] = {
      name: def.name, sku: def.sku, sellPrice: def.sellPrice, costPrice: def.costPrice,
      reorderLevel: def.reorderLevel, onHand,
      lowStock: onHand <= def.reorderLevel,
      stock_value_cost: round2(onHand * def.costPrice),
      retail_value: round2(onHand * def.sellPrice),
    };
  }
  const activeProducts = Object.values(productTruth);
  const lowStockRows = activeProducts.filter((x) => x.lowStock).sort((x, y) => x.onHand - y.onHand || x.name.localeCompare(y.name))
    .map((x) => ({ name: x.name, onHand: x.onHand, reorderLevel: x.reorderLevel, gap: x.reorderLevel - x.onHand }));
  const stock = {
    active_products: activeProducts.length,
    units_on_hand: activeProducts.reduce((s, x) => s + x.onHand, 0),
    stock_value_cost: round2(activeProducts.reduce((s, x) => s + x.stock_value_cost, 0)),
    retail_value: round2(activeProducts.reduce((s, x) => s + x.retail_value, 0)),
    low_stock_count: lowStockRows.length,
    out_of_stock_count: activeProducts.filter((x) => x.onHand === 0).length,
  };
  const lowStock = {
    total_low_stock: lowStockRows.length,
    out_of_stock: stock.out_of_stock_count,
    rows: lowStockRows,
  };
  const valuation = {
    totals: {
      active_products: stock.active_products,
      units_on_hand: stock.units_on_hand,
      stock_value_cost: stock.stock_value_cost,
      retail_value: stock.retail_value,
    },
    top_items: activeProducts.filter((x) => x.onHand > 0).sort((x, y) => y.stock_value_cost - x.stock_value_cost || x.name.localeCompare(y.name))
      .map((x) => ({ name: x.name, onHand: x.onHand, stock_value_cost: x.stock_value_cost })),
  };
  // Dead stock: active products with stock > 0 and no counted sale in the last `days` days (default 60).
  // Our fixture only has one never-sold product (Diya); every other in-stock product sold within 7 days.
  const dead = {
    days: 60,
    total_dead: 1,
    rows: [{ name: products.diya.name, onHand: productTruth.diya.onHand, stock_value_cost: productTruth.diya.stock_value_cost }],
  };

  // --- customers (lifetime, like customer_summary)
  const customerTruth = {};
  for (const [key, c] of Object.entries(customers)) {
    const cs = counted.filter((o) => o.customer === key);
    customerTruth[key] = {
      name: c.name,
      orders: cs.length,
      total_spend: round2(cs.reduce((s, o) => s + o.total, 0)),
      outstanding: round2(cs.filter((o) => ['UNPAID', 'PARTIAL'].includes(o.payment)).reduce((s, o) => s + o.total, 0)),
    };
  }

  // --- order lookups
  const byKey = Object.fromEntries(orders.map((o) => [o.key, o]));
  const orderLookup = {
    big: { order_no: byKey.big.order_no, total: byKey.big.total, customer: byKey.big.customer_name },
    lastMonth: { order_no: byKey.lastMonth.order_no, total: byKey.lastMonth.total, customer: byKey.lastMonth.customer_name },
    cancelled: { order_no: byKey.cancelled.order_no, total: byKey.cancelled.total, customer: byKey.cancelled.customer_name },
    aarav: {
      latest_order_no: byKey.todayA.order_no,
      latest_total: byKey.todayA.total,
    },
    bhavna_latest: { order_no: byKey.todayB.order_no, total: byKey.todayB.total },
  };

  // --- statistical engine truth (forecast / reorder / anomalies) â€” deterministic read-only service
  const fcRice14 = await forecastService.forecast(A.tenant.id, products.rice.id, 14);
  const fcTiffin7 = await forecastService.forecast(A.tenant.id, products.tiffin.id, 7);
  const fcDiya14 = await forecastService.forecast(A.tenant.id, products.diya.id, 14);
  const reorderRes = await forecastService.reorderSuggestions(A.tenant.id);
  const anomaliesRes = await forecastService.anomalies(A.tenant.id);
  const reorderRows = (reorderRes.suggestions || []).map((s) => ({
    name: s.name, onHand: s.onHand, suggested_reorder_qty: s.suggestedReorderQty, urgency: s.urgency,
  }));
  const forecastTruth = {
    rice14: { name: fcRice14.product.name, horizon: 14, ...fcRice14.metrics },
    tiffin7: { name: fcTiffin7.product.name, horizon: 7, ...fcTiffin7.metrics },
    diya14: { name: fcDiya14.product.name, horizon: 14, ...fcDiya14.metrics },
  };
  const reorder = {
    total_suggestions: reorderRows.length,
    high_urgency: reorderRows.filter((r) => r.urgency === 'High').length,
    rows: reorderRows,
  };
  const anomalies = {
    large_order_count: (anomaliesRes.largeOrders || []).length,
    large_order_total: anomaliesRes.largeOrders?.[0]?.total ?? null,
    large_order_no: anomaliesRes.largeOrders?.[0]?.orderNo ?? null,
    stock_drop_count: (anomaliesRes.stockDrops || []).length,
    stock_drop_qty: anomaliesRes.stockDrops?.[0]?.quantity ?? null,
    stock_drop_product: anomaliesRes.stockDrops?.[0]?.productName ?? null,
  };

  const knowledge = {
    create_order_title: 'How to create an order',
    reorder_title: 'How reorder suggestions work',
  };

  const truth = {
    tenantId: A.tenant.id,
    meta: {
      decoy: {
        productName: 'Zephyr Quantum Flux Capacitor',
        productSku: 'ZEPHYR-001',
        customerName: 'Zephyr Secret Buyer',
        orderNo: 'ORD-DECOY-0001',
        amount: 777777.77,
      },
      nowIso: now.toISOString(),
    },
    products: productTruth,
    sales,
    compare,
    top_products: {
      this_month: topProducts('this_month'),
      last_month: topProducts('last_month'),
      last_30_days: topProducts('last_30_days'),
      this_week: topProducts('this_week'),
    },
    top_customers: {
      this_month: topCustomers('this_month'),
      last_30_days: topCustomers('last_30_days'),
    },
    profit: {
      this_month: profit('this_month'),
      last_month: profit('last_month'),
      last_30_days: profit('last_30_days'),
    },
    receivables,
    pending,
    stock,
    low_stock: lowStock,
    valuation,
    dead_stock: dead,
    customers: customerTruth,
    order_lookup: orderLookup,
    movements: {
      diya: { product: products.diya.name, type: 'DAMAGE', quantity: -15 },
    },
    forecast: forecastTruth,
    reorder,
    anomalies,
    knowledge,
  };

  return {
    tenantId: A.tenant.id,
    userId: A.user.id,
    email: A.user.email,
    token: tokenA,
    tenantName: A.tenant.name,
    decoyTenantId: B.tenant.id,
    ids: {
      products: Object.fromEntries(Object.entries(products).map(([k, v]) => [k, v.id])),
      customers: Object.fromEntries(Object.entries(customers).map(([k, v]) => [k, v.id])),
      orders: createdOrders,
    },
    truth,
  };
}

async function cleanupEvalFixture(fixture) {
  if (!fixture) return;
  const ids = [fixture.tenantId, fixture.decoyTenantId].filter(Boolean);
  if (ids.length) await query('DELETE FROM tenants WHERE id = ANY($1)', [ids]);
}

module.exports = {
  PASSWORD, TZ, DAY_KEYS,
  setupEvalFixture, cleanupEvalFixture,
  _internal: { istParts, istInstant, inPeriod: null },
};

