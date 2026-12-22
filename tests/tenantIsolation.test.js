process.env.NODE_ENV = 'test';
require('dotenv').config();
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

const request = require('supertest');
const app = require('../src/app');
const { pool, query } = require('../src/config/db');

const rnd = () => Math.random().toString(36).slice(2, 8);
const PASSWORD = 'Passw0rd!123';

async function signup(company) {
  const res = await request(app).post('/api/v1/auth/signup').send({
    companyName: company, ownerName: 'Owner ' + company, email: `${rnd()}@test.dev`, password: PASSWORD,
  });
  expect(res.status).toBe(201);
  return res.body.data; // { token, user, tenant }
}

const bearer = (t) => ({ Authorization: `Bearer ${t}` });

let A, B, productA;

beforeAll(async () => {
  A = await signup('Alpha Traders');
  B = await signup('Beta Stores');
  const res = await request(app).post('/api/v1/products').set(bearer(A.token))
    .send({ sku: 'SKU-1', name: 'Alpha Widget', sellPrice: 100 });
  expect(res.status).toBe(201);
  productA = res.body.data;
});

afterAll(async () => {
  await query('DELETE FROM tenants WHERE id = ANY($1)', [[A.tenant.id, B.tenant.id]]); // cascade
  await pool.end();
});

describe('auth', () => {
  test('protected route bina token ke 401', async () => {
    expect((await request(app).get('/api/v1/products')).status).toBe(401);
  });

  test('login works + galat password 401', async () => {
    const ok = await request(app).post('/api/v1/auth/login').send({ email: A.user.email, password: PASSWORD });
    expect(ok.status).toBe(200);
    expect(ok.body.data.token).toBeTruthy();
    const bad = await request(app).post('/api/v1/auth/login').send({ email: A.user.email, password: 'wrong-pass' });
    expect(bad.status).toBe(401);
  });

  test('duplicate email signup 409', async () => {
    const res = await request(app).post('/api/v1/auth/signup').send({
      companyName: 'Dup Co', ownerName: 'Dup', email: A.user.email, password: PASSWORD,
    });
    expect(res.status).toBe(409);
  });
});

describe('tenant isolation', () => {
  test('Tenant B, Tenant A ka product id se fetch kare -> 404', async () => {
    const res = await request(app).get(`/api/v1/products/${productA.id}`).set(bearer(B.token));
    expect(res.status).toBe(404);
  });

  test('Tenant B ki list mein Tenant A ka data nahi', async () => {
    const res = await request(app).get('/api/v1/products').set(bearer(B.token));
    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(0);
  });

  test('Tenant A apna product dekh sakta hai', async () => {
    const res = await request(app).get(`/api/v1/products/${productA.id}`).set(bearer(A.token));
    expect(res.status).toBe(200);
  });

  test('same SKU dono tenants mein allowed (UNIQUE(tenant_id, sku))', async () => {
    const res = await request(app).post('/api/v1/products').set(bearer(B.token))
      .send({ sku: 'SKU-1', name: 'Beta Widget' });
    expect(res.status).toBe(201);
  });

  test('body mein tenant_id bhejne se kuch nahi badalta (JWT hi source of truth)', async () => {
    const res = await request(app).post('/api/v1/products').set(bearer(B.token))
      .send({ sku: 'SKU-HACK', name: 'Hack', tenant_id: A.tenant.id, tenantId: A.tenant.id });
    expect(res.status).toBe(201);
    expect(res.body.data.tenant_id).toBe(B.tenant.id);
  });
});

describe('RBAC', () => {
  test('staff product create nahi kar sakta (403), read kar sakta hai', async () => {
    const email = `${rnd()}@test.dev`;
    const create = await request(app).post('/api/v1/users').set(bearer(A.token))
      .send({ name: 'Staff One', email, password: PASSWORD, role: 'staff' });
    expect(create.status).toBe(201);
    const login = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD });
    const staff = login.body.data.token;

    expect((await request(app).get('/api/v1/products').set(bearer(staff))).status).toBe(200);
    expect((await request(app).post('/api/v1/products').set(bearer(staff))
      .send({ sku: 'X', name: 'X' })).status).toBe(403);
    expect((await request(app).get('/api/v1/users').set(bearer(staff))).status).toBe(403);
  });
});

describe('suspended tenant', () => {
  test('suspend hote hi login + purane token dono block', async () => {
    const C = await signup('Gamma Co');
    await query(`UPDATE tenants SET status='suspended' WHERE id=$1`, [C.tenant.id]);
    const login = await request(app).post('/api/v1/auth/login').send({ email: C.user.email, password: PASSWORD });
    expect(login.status).toBe(403);
    const old = await request(app).get('/api/v1/products').set(bearer(C.token));
    expect(old.status).toBe(403);
    await query('DELETE FROM tenants WHERE id=$1', [C.tenant.id]);
  });
});
