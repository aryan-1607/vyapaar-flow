process.env.NODE_ENV = 'test';
require('dotenv').config();
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

const request = require('supertest');
const app = require('../src/app');
const { pool, query } = require('../src/config/db');

const PASSWORD = 'Passw0rd!123';
const rnd = () => Math.random().toString(36).slice(2, 8);
const bearer = (t) => ({ Authorization: `Bearer ${t}` });

let tenantIds = [];

async function signup(company) {
  const res = await request(app).post('/api/v1/auth/signup').send({
    companyName: company,
    ownerName: 'Theme Tester',
    email: `theme-${rnd()}@test.dev`,
    password: PASSWORD,
  });
  expect(res.status).toBe(201);
  tenantIds.push(res.body.data.tenant.id);
  return res.body.data;
}

afterAll(async () => {
  if (tenantIds.length) {
    await query('DELETE FROM tenants WHERE id = ANY($1)', [tenantIds]);
  }
  await pool.end();
});

describe('user theme preference', () => {
  test('defaults to light mode, persists dark/light per user, and rejects invalid values', async () => {
    const userA = await signup('Theme Alpha');
    const userB = await signup('Theme Beta');

    // Initial state is light mode
    const meA1 = await request(app).get('/api/v1/auth/me').set(bearer(userA.token));
    expect(meA1.status).toBe(200);
    expect(meA1.body.data.theme).toBe('light');

    // User A switches to dark mode
    const patchDark = await request(app)
      .patch('/api/v1/auth/profile')
      .set(bearer(userA.token))
      .send({ theme: 'dark' });
    expect(patchDark.status).toBe(200);
    expect(patchDark.body.data.theme).toBe('dark');

    // Persisted on subsequent /auth/me fetch
    const meA2 = await request(app).get('/api/v1/auth/me').set(bearer(userA.token));
    expect(meA2.status).toBe(200);
    expect(meA2.body.data.theme).toBe('dark');

    // User B remains in light mode
    const meB = await request(app).get('/api/v1/auth/me').set(bearer(userB.token));
    expect(meB.status).toBe(200);
    expect(meB.body.data.theme).toBe('light');

    // Invalid theme is rejected
    const badPatch = await request(app)
      .patch('/api/v1/auth/profile')
      .set(bearer(userA.token))
      .send({ theme: 'sepia' });
    expect(badPatch.status).toBe(400);

    // User A switches back to light mode
    const patchLight = await request(app)
      .patch('/api/v1/auth/profile')
      .set(bearer(userA.token))
      .send({ theme: 'light' });
    expect(patchLight.status).toBe(200);
    expect(patchLight.body.data.theme).toBe('light');
  });
});
