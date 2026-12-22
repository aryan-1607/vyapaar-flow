process.env.NODE_ENV = 'test';
require('dotenv').config();
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

const request = require('supertest');
const app = require('../src/app');
const { pool, query } = require('../src/config/db');

const PASSWORD = 'Passw0rd!123';
const rnd = () => Math.random().toString(36).slice(2, 8);
const bearer = (t) => ({ Authorization: `Bearer ${t}` });
const api = (t) => ({
  get: (u) => request(app).get(u).set(bearer(t)),
  post: (u, b) => request(app).post(u).set(bearer(t)).send(b),
  patch: (u, b) => request(app).patch(u).set(bearer(t)).send(b),
  del: (u) => request(app).delete(u).set(bearer(t)),
});

async function signup(company) {
  const res = await request(app).post('/api/v1/auth/signup').send({
    companyName: company, ownerName: 'Owner', email: `${rnd()}@test.dev`, password: PASSWORD,
  });
  expect(res.status).toBe(201);
  return res.body.data;
}

async function makeUser(ownerToken, role) {
  const email = `${rnd()}@test.dev`;
  const c = await api(ownerToken).post('/api/v1/users', { name: `${role} user`, email, password: PASSWORD, role });
  expect(c.status).toBe(201);
  const l = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD });
  return l.body.data.token;
}

// Product banao aur stock ledger ke through daalo
async function makeProduct(t, { sku = `SKU-${rnd()}`, sellPrice = 100, taxPct = 0, stock = 0, reorderLevel = 0 } = {}) {
  const r = await api(t).post('/api/v1/products', { sku, name: `P ${sku}`, sellPrice, taxPct, reorderLevel });
  expect(r.status).toBe(201);
  if (stock > 0) {
    const a = await api(t).post('/api/v1/inventory/adjust', { productId: r.body.data.id, type: 'PURCHASE_IN', delta: stock, note: 'opening stock' });
    expect(a.status).toBe(201);
  }
  return r.body.data;
}

const onHand = async (t, id) => (await api(t).get(`/api/v1/products/${id}`)).body.data.on_hand;
const placeOrder = (t, productId, qty = 1, extra = {}) =>
  api(t).post('/api/v1/orders', { items: [{ productId, qty }], ...extra });

let A; let B; let tA; let tB;

beforeAll(async () => {
  A = await signup('Day2 Alpha');
  B = await signup('Day2 Beta');
  tA = A.token;
  tB = B.token;
});

afterAll(async () => {
  await query('DELETE FROM tenants WHERE id = ANY($1)', [[A.tenant.id, B.tenant.id]]);
  await pool.end();
});

describe('products: update / archive', () => {
  test('PATCH badalta hai, on_hand nahi (stripUnknown)', async () => {
    const p = await makeProduct(tA, { stock: 5 });
    const r = await api(tA).patch(`/api/v1/products/${p.id}`, { name: 'Renamed', sellPrice: 150, on_hand: 999 });
    expect(r.status).toBe(200);
    expect(r.body.data.name).toBe('Renamed');
    expect(Number(r.body.data.sell_price)).toBe(150);
    expect(r.body.data.on_hand).toBe(5);
  });

  test('partial PATCH baaki fields reset nahi karta', async () => {
    const p = await makeProduct(tA, { sellPrice: 80, taxPct: 12 });
    const r = await api(tA).patch(`/api/v1/products/${p.id}`, { name: 'Only name' });
    expect(Number(r.body.data.sell_price)).toBe(80);
    expect(Number(r.body.data.tax_pct)).toBe(12);
  });

  test('DELETE = archive, default list se gayab, status=archived mein hai', async () => {
    const p = await makeProduct(tA);
    const d = await api(tA).del(`/api/v1/products/${p.id}`);
    expect(d.status).toBe(200);
    expect(d.body.data.status).toBe('archived');
    const active = await api(tA).get('/api/v1/products?limit=100');
    expect(active.body.data.items.find((x) => x.id === p.id)).toBeUndefined();
    const arch = await api(tA).get('/api/v1/products?status=archived&limit=100');
    expect(arch.body.data.items.find((x) => x.id === p.id)).toBeTruthy();
  });

  test('dusre tenant ka product PATCH/DELETE -> 404', async () => {
    const p = await makeProduct(tA);
    expect((await api(tB).patch(`/api/v1/products/${p.id}`, { name: 'hack' })).status).toBe(404);
    expect((await api(tB).del(`/api/v1/products/${p.id}`)).status).toBe(404);
  });

  test('SKU duplicate (same tenant) PATCH -> 409', async () => {
    const p1 = await makeProduct(tA, { sku: `DUP-${rnd()}` });
    const p2 = await makeProduct(tA);
    const r = await api(tA).patch(`/api/v1/products/${p2.id}`, { sku: p1.sku });
    expect(r.status).toBe(409);
  });
});

describe('customers', () => {
  test('CRUD + search', async () => {
    const tag = rnd();
    const c = await api(tA).post('/api/v1/customers', { name: `Cust ${tag}`, email: `C${tag}@x.com`, phone: '9999999999' });
    expect(c.status).toBe(201);
    expect(c.body.data.email).toBe(`c${tag}@x.com`);
    const s = await api(tA).get(`/api/v1/customers?search=${tag}`);
    expect(s.body.data.items).toHaveLength(1);
    const u = await api(tA).patch(`/api/v1/customers/${c.body.data.id}`, { phone: '8888888888' });
    expect(u.body.data.phone).toBe('8888888888');
    expect(u.body.data.name).toBe(`Cust ${tag}`);
    const d = await api(tA).del(`/api/v1/customers/${c.body.data.id}`);
    expect(d.status).toBe(200);
    expect((await api(tA).get(`/api/v1/customers/${c.body.data.id}`)).status).toBe(404);
  });

  test('dusre tenant ka customer get/patch/delete -> 404', async () => {
    const c = await api(tA).post('/api/v1/customers', { name: 'Private Cust' });
    const id = c.body.data.id;
    expect((await api(tB).get(`/api/v1/customers/${id}`)).status).toBe(404);
    expect((await api(tB).patch(`/api/v1/customers/${id}`, { name: 'x' })).status).toBe(404);
    expect((await api(tB).del(`/api/v1/customers/${id}`)).status).toBe(404);
    expect((await api(tB).get('/api/v1/customers?search=Private')).body.data.items).toHaveLength(0);
  });

  test('order wala customer delete -> 409, stats cancelled ko ginte nahi', async () => {
    const c = (await api(tA).post('/api/v1/customers', { name: 'Buyer' })).body.data;
    const p = await makeProduct(tA, { sellPrice: 100, stock: 10 });
    const o = await placeOrder(tA, p.id, 2, { customerId: c.id });
    expect(o.status).toBe(201);
    expect((await api(tA).del(`/api/v1/customers/${c.id}`)).status).toBe(409);

    let det = (await api(tA).get(`/api/v1/customers/${c.id}`)).body.data;
    expect(det.order_count).toBe(1);
    expect(Number(det.total_spend)).toBe(200);

    await api(tA).patch(`/api/v1/orders/${o.body.data.id}/status`, { status: 'CANCELLED' });
    det = (await api(tA).get(`/api/v1/customers/${c.id}`)).body.data;
    expect(det.order_count).toBe(1);
    expect(Number(det.total_spend)).toBe(0);
  });
});

describe('inventory', () => {
  test('adjust: ledger before/after/quantity sahi', async () => {
    const p = await makeProduct(tA, { stock: 10 });
    const r = await api(tA).post('/api/v1/inventory/adjust', { productId: p.id, delta: -3, note: 'count correction' });
    expect(r.status).toBe(201);
    expect(r.body.data.onHand).toBe(7);
    expect(r.body.data.movement).toMatchObject({ type: 'ADJUSTMENT', quantity: -3, before_qty: 10, after_qty: 7 });
    expect(await onHand(tA, p.id)).toBe(7);
  });

  test('adjust: negative stock 409, note missing 400, galat sign 400', async () => {
    const p = await makeProduct(tA, { stock: 2 });
    expect((await api(tA).post('/api/v1/inventory/adjust', { productId: p.id, delta: -5, note: 'too many' })).status).toBe(409);
    expect((await api(tA).post('/api/v1/inventory/adjust', { productId: p.id, delta: -1 })).status).toBe(400);
    expect((await api(tA).post('/api/v1/inventory/adjust', { productId: p.id, type: 'DAMAGE', delta: 2, note: 'bad sign' })).status).toBe(400);
    expect((await api(tA).post('/api/v1/inventory/adjust', { productId: p.id, type: 'PURCHASE_IN', delta: -1, note: 'bad sign' })).status).toBe(400);
    expect(await onHand(tA, p.id)).toBe(2);
  });

  test('adjust: dusre tenant ka product -> 404', async () => {
    const p = await makeProduct(tA, { stock: 2 });
    expect((await api(tB).post('/api/v1/inventory/adjust', { productId: p.id, delta: 1, note: 'steal' })).status).toBe(404);
  });

  test('movements: filter + dusre tenant ko nahi dikhte', async () => {
    const p = await makeProduct(tA, { stock: 4 });
    await api(tA).post('/api/v1/inventory/adjust', { productId: p.id, type: 'DAMAGE', delta: -1, note: 'broken' });
    const r = await api(tA).get(`/api/v1/inventory/movements?productId=${p.id}`);
    expect(r.body.data.total).toBe(2);
    expect(r.body.data.items.map((m) => m.type).sort()).toEqual(['DAMAGE', 'PURCHASE_IN']);
    expect(r.body.data.items[0].sku).toBe(p.sku);
    const other = await api(tB).get(`/api/v1/inventory/movements?productId=${p.id}`);
    expect(other.body.data.total).toBe(0);
  });

  test('low-stock list', async () => {
    const low = await makeProduct(tA, { stock: 3, reorderLevel: 5 });
    const ok = await makeProduct(tA, { stock: 50, reorderLevel: 5 });
    const r = await api(tA).get('/api/v1/inventory/low-stock');
    const ids = r.body.data.map((x) => x.id);
    expect(ids).toContain(low.id);
    expect(ids).not.toContain(ok.id);
    const f = await api(tA).get('/api/v1/products?lowStock=true&limit=100');
    expect(f.body.data.items.map((x) => x.id)).toContain(low.id);
  });

  test('staff stock adjust nahi kar sakta', async () => {
    const staff = await makeUser(tA, 'staff');
    const p = await makeProduct(tA);
    expect((await api(staff).post('/api/v1/inventory/adjust', { productId: p.id, delta: 1, note: 'nope' })).status).toBe(403);
  });
});

describe('orders: create', () => {
  test('stock kam hota hai, SALE_OUT ledger, totals sahi (561)', async () => {
    const p1 = await makeProduct(tA, { sellPrice: 100, taxPct: 18, stock: 10 });
    const p2 = await makeProduct(tA, { sellPrice: 49.5, taxPct: 0, stock: 10 });
    const r = await api(tA).post('/api/v1/orders', {
      items: [{ productId: p1.id, qty: 4 }, { productId: p2.id, qty: 2 }],
      discount: 10,
    });
    expect(r.status).toBe(201);
    const o = r.body.data;
    expect(o.status).toBe('CONFIRMED');
    expect(o.order_no).toMatch(/^ORD-\d{4}-\d{4}$/);
    expect(Number(o.subtotal)).toBe(499);
    expect(Number(o.tax)).toBe(72);
    expect(Number(o.discount)).toBe(10);
    expect(Number(o.total)).toBe(561);
    expect(o.items).toHaveLength(2);
    expect(await onHand(tA, p1.id)).toBe(6);
    expect(await onHand(tA, p2.id)).toBe(8);
    const mv = await api(tA).get(`/api/v1/inventory/movements?productId=${p1.id}&type=SALE_OUT`);
    expect(mv.body.data.items[0]).toMatchObject({ quantity: -4, before_qty: 10, after_qty: 6, ref_type: 'order', ref_id: o.id });
  });

  test('same product do baar -> qty merge', async () => {
    const p = await makeProduct(tA, { stock: 10 });
    const r = await api(tA).post('/api/v1/orders', { items: [{ productId: p.id, qty: 1 }, { productId: p.id, qty: 2 }] });
    expect(r.status).toBe(201);
    expect(r.body.data.items).toHaveLength(1);
    expect(r.body.data.items[0].qty).toBe(3);
    expect(await onHand(tA, p.id)).toBe(7);
  });

  test('price snapshot: baad mein price badle to purana order same', async () => {
    const p = await makeProduct(tA, { sellPrice: 100, stock: 5 });
    const o = (await placeOrder(tA, p.id, 1)).body.data;
    await api(tA).patch(`/api/v1/products/${p.id}`, { sellPrice: 200 });
    const again = (await api(tA).get(`/api/v1/orders/${o.id}`)).body.data;
    expect(Number(again.items[0].unit_price)).toBe(100);
    expect(Number(again.total)).toBe(100);
  });

  test('insufficient stock -> 409 aur poora rollback', async () => {
    const p1 = await makeProduct(tA, { stock: 5 });
    const p2 = await makeProduct(tA, { stock: 1 });
    const before = (await api(tA).get('/api/v1/orders?limit=1')).body.data.total;
    const r = await api(tA).post('/api/v1/orders', { items: [{ productId: p1.id, qty: 2 }, { productId: p2.id, qty: 3 }] });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('INSUFFICIENT_STOCK');
    expect(await onHand(tA, p1.id)).toBe(5);
    expect(await onHand(tA, p2.id)).toBe(1);
    expect((await api(tA).get('/api/v1/orders?limit=1')).body.data.total).toBe(before);
  });

  test('validation / edge cases', async () => {
    const p = await makeProduct(tA, { stock: 5 });
    const arch = await makeProduct(tA, { stock: 5 });
    await api(tA).del(`/api/v1/products/${arch.id}`);
    const otherTenantProduct = await makeProduct(tB, { stock: 5 });
    const otherCustomer = (await api(tB).post('/api/v1/customers', { name: 'B cust' })).body.data;
    const fake = '11111111-1111-4111-8111-111111111111';

    expect((await placeOrder(tA, arch.id)).status).toBe(409);
    expect((await placeOrder(tA, p.id, 1, { customerId: fake })).status).toBe(404);
    expect((await placeOrder(tA, p.id, 1, { customerId: otherCustomer.id })).status).toBe(404);
    expect((await placeOrder(tA, otherTenantProduct.id)).status).toBe(404);
    expect((await placeOrder(tA, p.id, 1, { discount: 100000 })).status).toBe(400);
    expect((await placeOrder(tA, p.id, 0)).status).toBe(400);
    expect((await api(tA).post('/api/v1/orders', { items: [] })).status).toBe(400);
    expect(await onHand(tA, p.id)).toBe(5);
    expect(await onHand(tB, otherTenantProduct.id)).toBe(5);
  });

  test('staff order bana sakta hai, viewer nahi', async () => {
    const staff = await makeUser(tA, 'staff');
    const viewer = await makeUser(tA, 'viewer');
    const p = await makeProduct(tA, { stock: 5 });
    expect((await placeOrder(staff, p.id)).status).toBe(201);
    expect((await placeOrder(viewer, p.id)).status).toBe(403);
    expect((await api(viewer).get('/api/v1/orders')).status).toBe(200);
  });
});

describe('orders: status flow', () => {
  test('valid steps, galat jump 409, history sahi', async () => {
    const p = await makeProduct(tA, { stock: 5 });
    const o = (await placeOrder(tA, p.id)).body.data;
    const patch = (s) => api(tA).patch(`/api/v1/orders/${o.id}/status`, { status: s });

    expect((await patch('DELIVERED')).status).toBe(409);
    expect((await patch('PROCESSING')).status).toBe(200);
    expect((await patch('SHIPPED')).status).toBe(200);
    const d = await patch('DELIVERED');
    expect(d.status).toBe(200);
    expect((await patch('CANCELLED')).status).toBe(409);

    const hist = d.body.data.history.map((h) => `${h.from_status}>${h.to_status}`);
    expect(hist).toEqual(['null>CONFIRMED', 'CONFIRMED>PROCESSING', 'PROCESSING>SHIPPED', 'SHIPPED>DELIVERED']);
    expect(d.body.data.history[1].user_name).toBeTruthy();
  });

  test('cancel -> stock wapas (RETURN_IN), terminal state', async () => {
    const p = await makeProduct(tA, { stock: 10 });
    const o = (await placeOrder(tA, p.id, 4)).body.data;
    expect(await onHand(tA, p.id)).toBe(6);
    const c = await api(tA).patch(`/api/v1/orders/${o.id}/status`, { status: 'CANCELLED' });
    expect(c.status).toBe(200);
    expect(await onHand(tA, p.id)).toBe(10);
    const mv = await api(tA).get(`/api/v1/inventory/movements?productId=${p.id}&type=RETURN_IN`);
    expect(mv.body.data.items[0]).toMatchObject({ quantity: 4, before_qty: 6, after_qty: 10 });
    expect((await api(tA).patch(`/api/v1/orders/${o.id}/status`, { status: 'PROCESSING' })).status).toBe(409);
  });

  test('delivered -> returned -> stock wapas', async () => {
    const p = await makeProduct(tA, { stock: 5 });
    const o = (await placeOrder(tA, p.id, 2)).body.data;
    for (const s of ['PROCESSING', 'SHIPPED', 'DELIVERED', 'RETURNED']) {
      expect((await api(tA).patch(`/api/v1/orders/${o.id}/status`, { status: s })).status).toBe(200);
    }
    expect(await onHand(tA, p.id)).toBe(5);
  });

  test('double cancel parallel -> [200, 409], stock sirf ek baar wapas', async () => {
    const p = await makeProduct(tA, { stock: 10 });
    const o = (await placeOrder(tA, p.id, 3)).body.data;
    const results = await Promise.all([1, 2].map(() => api(tA).patch(`/api/v1/orders/${o.id}/status`, { status: 'CANCELLED' })));
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await onHand(tA, p.id)).toBe(10);
  });

  test('staff status nahi badal sakta', async () => {
    const staff = await makeUser(tA, 'staff');
    const p = await makeProduct(tA, { stock: 2 });
    const o = (await placeOrder(tA, p.id)).body.data;
    expect((await api(staff).patch(`/api/v1/orders/${o.id}/status`, { status: 'PROCESSING' })).status).toBe(403);
  });
});

describe('orders: list / detail / isolation', () => {
  test('list filters (status, search, customer)', async () => {
    const c = (await api(tA).post('/api/v1/customers', { name: 'Filter Cust' })).body.data;
    const p = await makeProduct(tA, { stock: 5 });
    const o = (await placeOrder(tA, p.id, 1, { customerId: c.id })).body.data;
    const byCust = await api(tA).get(`/api/v1/orders?customerId=${c.id}`);
    expect(byCust.body.data.total).toBe(1);
    expect(byCust.body.data.items[0].customer_name).toBe('Filter Cust');
    const bySearch = await api(tA).get(`/api/v1/orders?search=${o.order_no}`);
    expect(bySearch.body.data.items.map((x) => x.id)).toContain(o.id);
    const byStatus = await api(tA).get('/api/v1/orders?status=SHIPPED&limit=100');
    expect(byStatus.body.data.items.map((x) => x.id)).not.toContain(o.id);
  });

  test('dusre tenant: order get/status 404, list empty', async () => {
    const p = await makeProduct(tA, { stock: 5 });
    const o = (await placeOrder(tA, p.id)).body.data;
    expect((await api(tB).get(`/api/v1/orders/${o.id}`)).status).toBe(404);
    expect((await api(tB).patch(`/api/v1/orders/${o.id}/status`, { status: 'PROCESSING' })).status).toBe(404);
    const list = await api(tB).get(`/api/v1/orders?search=${o.order_no}`);
    expect(list.body.data.items.filter((x) => x.id === o.id)).toHaveLength(0);
    expect(await onHand(tA, p.id)).toBe(4);
  });
});

describe('concurrency', () => {
  test('stock 1, 10 parallel orders -> exactly 1 success', async () => {
    const T = await signup('Concurrency One');
    const p = await makeProduct(T.token, { stock: 1 });
    const results = await Promise.all(Array.from({ length: 10 }, () => placeOrder(T.token, p.id, 1)));
    const codes = results.map((r) => r.status);
    expect(codes.filter((c) => c === 201)).toHaveLength(1);
    expect(codes.filter((c) => c === 409)).toHaveLength(9);
    expect(await onHand(T.token, p.id)).toBe(0);
    await query('DELETE FROM tenants WHERE id = $1', [T.tenant.id]);
  });

  test('stock 5, 10 parallel orders -> exactly 5 success, order numbers unique', async () => {
    const T = await signup('Concurrency Five');
    const p = await makeProduct(T.token, { stock: 5 });
    const results = await Promise.all(Array.from({ length: 10 }, () => placeOrder(T.token, p.id, 1)));
    const ok = results.filter((r) => r.status === 201);
    expect(ok).toHaveLength(5);
    expect(results.filter((r) => r.status === 409)).toHaveLength(5);
    expect(await onHand(T.token, p.id)).toBe(0);
    const nos = ok.map((r) => r.body.data.order_no);
    expect(new Set(nos).size).toBe(5);
    await query('DELETE FROM tenants WHERE id = $1', [T.tenant.id]);
  });
});

describe('dashboard summary', () => {
  test('KPIs, 30-din salesTrend, topProducts, lowStockItems aur tenant isolation', async () => {
    const T1 = await signup('Dash Tenant 1');
    const T2 = await signup('Dash Tenant 2');

    // Product with stock 10, reorderLevel 8 -> after selling 3, stock becomes 7 (<= 8, low stock!)
    const p = await makeProduct(T1.token, { sellPrice: 150, taxPct: 0, stock: 10, reorderLevel: 8 });
    const o = (await placeOrder(T1.token, p.id, 3)).body.data;
    // Cancelled order should NOT count in sales or topProducts
    const p2 = await makeProduct(T1.token, { sellPrice: 500, stock: 5, reorderLevel: 0 });
    const cancelled = (await placeOrder(T1.token, p2.id, 1)).body.data;
    await api(T1.token).patch(`/api/v1/orders/${cancelled.id}/status`, { status: 'CANCELLED' });

    const r1 = await api(T1.token).get('/api/v1/dashboard/summary');
    expect(r1.status).toBe(200);
    const d1 = r1.body.data;
    expect(Number(d1.kpis.sales_today)).toBe(Number(o.total));
    expect(Number(d1.kpis.sales_month)).toBe(Number(o.total));
    expect(d1.kpis.orders_month).toBe(1);
    expect(d1.kpis.pending_orders).toBe(1);
    expect(d1.kpis.low_stock_count).toBeGreaterThanOrEqual(1);
    expect(d1.lowStockItems.map((x) => x.id)).toContain(p.id);
    expect(d1.salesTrend).toHaveLength(30);
    expect(d1.topProducts.map((x) => x.id)).toContain(p.id);
    expect(d1.topProducts.map((x) => x.id)).not.toContain(p2.id);
    expect(d1.recentOrders.map((x) => x.id)).toContain(o.id);
    expect(d1.ordersByStatus.find((s) => s.status === 'CONFIRMED')?.count).toBe(1);

    // Tenant 2 bilkul khali hona chahiye
    const r2 = await api(T2.token).get('/api/v1/dashboard/summary');
    expect(r2.status).toBe(200);
    const d2 = r2.body.data;
    expect(Number(d2.kpis.sales_today)).toBe(0);
    expect(Number(d2.kpis.sales_month)).toBe(0);
    expect(d2.kpis.orders_month).toBe(0);
    expect(d2.kpis.pending_orders).toBe(0);
    expect(d2.kpis.low_stock_count).toBe(0);
    expect(d2.salesTrend).toHaveLength(30);
    expect(d2.topProducts).toEqual([]);
    expect(d2.ordersByStatus).toEqual([]);
    expect(d2.recentOrders).toEqual([]);
    expect(d2.lowStockItems).toEqual([]);

    await query('DELETE FROM tenants WHERE id = ANY($1)', [[T1.tenant.id, T2.tenant.id]]);
  });
});

describe('oauth and profile management', () => {
  test('oauth providers endpoint returns status', async () => {
    const r = await request(app).get('/api/v1/auth/oauth/providers');
    expect(r.status).toBe(200);
    expect(r.body.data).toHaveProperty('google');
    expect(r.body.data).not.toHaveProperty('facebook');
  });

  test('profile update: personal fields + company name RBAC + duplicate email', async () => {
    const owner = await signup('Profile Org');
    const staffToken = await makeUser(owner.token, 'staff');

    // Owner updates personal + companyName
    const p1 = await api(owner.token).patch('/api/v1/auth/profile', {
      name: 'Owner Updated',
      phone: '+91 99999 11111',
      jobTitle: 'Founder',
      bio: 'Running operations',
      companyName: 'Profile Org Renamed',
    });
    expect(p1.status).toBe(200);
    expect(p1.body.data.name).toBe('Owner Updated');
    expect(p1.body.data.phone).toBe('+91 99999 11111');
    expect(p1.body.data.jobTitle).toBe('Founder');
    expect(p1.body.data.tenantName).toBe('Profile Org Renamed');

    // Staff cannot rename company
    const s1 = await api(staffToken).patch('/api/v1/auth/profile', { companyName: 'Hijack' });
    expect(s1.status).toBe(403);

    // Staff can update own personal info
    const s2 = await api(staffToken).patch('/api/v1/auth/profile', { jobTitle: 'Sales Rep' });
    expect(s2.status).toBe(200);
    expect(s2.body.data.jobTitle).toBe('Sales Rep');

    // Duplicate email -> 409
    const dup = await api(staffToken).patch('/api/v1/auth/profile', { email: owner.user.email });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('EMAIL_TAKEN');

    await query('DELETE FROM tenants WHERE id = $1', [owner.tenant.id]);
  });

  test('password change + OAuth user without password can set initial password', async () => {
    const authService = require('../src/modules/auth/service');
    const email = `oauth-${rnd()}@test.dev`;
    const created = await authService.oauthSignIn({
      provider: 'google',
      providerId: `gid-${rnd()}`,
      email,
      name: 'Google User',
      companyName: 'OAuth Co',
      emailVerified: true,
    });
    expect(created.token).toBeTruthy();

    // Password login fails cleanly when no password set
    const badLogin = await request(app).post('/api/v1/auth/login').send({ email, password: 'Password123' });
    expect(badLogin.status).toBe(401);

    // Check /me shows hasPassword=false, emailVerified=true & linkedProviders=['google']
    const me1 = await api(created.token).get('/api/v1/auth/me');
    expect(me1.status).toBe(200);
    expect(me1.body.data.hasPassword).toBe(false);
    expect(me1.body.data.emailVerified).toBe(true);
    expect(me1.body.data.linkedProviders).toEqual(['google']);

    // Set initial password without currentPassword (F8: rotates token & invalidates old token)
    const setPw = await api(created.token).patch('/api/v1/auth/password', { newPassword: 'NewPassword123' });
    expect(setPw.status).toBe(200);
    expect(setPw.body.data.token).toBeTruthy();
    expect((await api(created.token).get('/api/v1/auth/me')).status).toBe(401);

    // Now login works with new password
    const okLogin = await request(app).post('/api/v1/auth/login').send({ email, password: 'NewPassword123' });
    expect(okLogin.status).toBe(200);

    // F2: Changing again with wrong currentPassword returns 400 WRONG_CURRENT_PASSWORD (never 401)
    const badChange = await api(setPw.body.data.token).patch('/api/v1/auth/password', {
      currentPassword: 'WrongPassword',
      newPassword: 'AnotherPassword123',
    });
    expect(badChange.status).toBe(400);
    expect(badChange.body.error.code).toBe('WRONG_CURRENT_PASSWORD');

    await query('DELETE FROM tenants WHERE id = $1', [created.tenant.id]);
  });

  test('signup with phone and optional companyName stores phone and defaults workspace name', async () => {
    const email = `phone-${rnd()}@test.dev`;
    const res = await request(app).post('/api/v1/auth/signup').send({
      ownerName: 'Aryan Sharma',
      email,
      phone: '+919876543210',
      password: PASSWORD,
    });
    expect(res.status).toBe(201);
    expect(res.body.data.tenant.name).toBe("Aryan Sharma's Workspace");
    const me = await api(res.body.data.token).get('/api/v1/auth/me');
    expect(me.body.data.phone).toBe('+919876543210');
    await query('DELETE FROM tenants WHERE id = $1', [res.body.data.tenant.id]);
  });

  test('8-digit email OTP verification + organization & inventory onboarding', async () => {
    const owner = await signup('Onboard Org');
    const staffToken = await makeUser(owner.token, 'staff');

    const meBefore = await api(owner.token).get('/api/v1/auth/me');
    expect(meBefore.body.data.emailVerified).toBe(false);
    expect(meBefore.body.data.onboardingCompleted).toBe(false);

    // Send 8-digit Email OTP (must NEVER leak OTP in HTTP response)
    const { getLastTestEmail } = require('../src/modules/auth/mailer');
    const sendRes = await api(owner.token).post('/api/v1/auth/otp/send', {});
    expect(sendRes.status).toBe(200);
    expect(sendRes.body.data.sent).toBe(true);
    expect(sendRes.body.data.email).toBe(owner.user.email);
    expect(sendRes.body.data.devOtp).toBeUndefined();
    expect(sendRes.body.data.otp).toBeUndefined();

    const sentOtp = getLastTestEmail()?.otp;
    expect(sentOtp).toMatch(/^\d{8}$/);

    // Wrong OTP -> 400
    const badOtp = await api(owner.token).post('/api/v1/auth/otp/verify', { otp: '00000000' });
    if (sentOtp !== '00000000') expect(badOtp.status).toBe(400);

    // Correct 8-digit OTP -> verifies email
    const okOtp = await api(owner.token).post('/api/v1/auth/otp/verify', { otp: sentOtp });
    expect(okOtp.status).toBe(200);
    expect(okOtp.body.data.emailVerified).toBe(true);

    // Staff cannot modify organization onboarding
    const staffOrg = await api(staffToken).patch('/api/v1/auth/onboarding/organization', {
      organizationName: 'Hack',
      industry: 'Retail',
      country: 'India',
      currency: 'INR',
      language: 'English (India)',
      timezone: 'Asia/Kolkata',
      fiscalYear: 'April - March',
    });
    expect(staffOrg.status).toBe(403);

    // Owner configures organization profile
    const orgRes = await api(owner.token).patch('/api/v1/auth/onboarding/organization', {
      organizationName: 'Onboard Org Pvt Ltd',
      industry: 'Wholesale & Distribution',
      businessSize: 'Small (2–20)',
      country: 'India',
      state: 'Maharashtra',
      city: 'Mumbai',
      currency: 'INR',
      language: 'English (India)',
      timezone: 'Asia/Kolkata',
      inventoryStartDate: '2026-12-17',
      fiscalYear: 'April - March',
      valuationMethod: 'FIFO',
    });
    expect(orgRes.status).toBe(200);
    expect(orgRes.body.data.organization.industry).toBe('Wholesale & Distribution');
    expect(orgRes.body.data.organization.city).toBe('Mumbai');

    // Owner selects inventory focus
    const invRes = await api(owner.token).patch('/api/v1/auth/onboarding/inventory', {
      inventoryType: 'Manage warehouses',
      inventoryCapabilities: ['Low-stock automated alerts'],
      skuScale: '100 – 1,000 SKUs',
      salesChannels: ['B2B Wholesale'],
    });
    expect(invRes.status).toBe(200);
    expect(invRes.body.data.onboardingCompleted).toBe(true);
    expect(invRes.body.data.organization.inventoryType).toBe('Manage warehouses');

    await query('DELETE FROM tenants WHERE id = $1', [owner.tenant.id]);
  });
});
