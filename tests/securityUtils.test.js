const { escapeLike, likePattern } = require('../src/utils/like');
const { isValidTimezone, CURRENCIES, MAX_UNIT_PRICE } = require('../src/utils/constants');
const { amountInWords } = require('../src/utils/money');
const { parseCookies, serializeCookie } = require('../src/utils/cookies');
const { createRateLimiter } = require('../src/middlewares/rateLimit');

describe('security & utility fixes (no DB required)', () => {
  test('F15: escapeLike escapes %, _, and \\ wildcards', () => {
    expect(escapeLike('100%_test\\path')).toBe('100\\%\\_test\\\\path');
    expect(likePattern('%')).toBe('%\\%' + '%');
  });

  test('F9: timezone & currency validation', () => {
    expect(isValidTimezone('Asia/Kolkata')).toBe(true);
    expect(isValidTimezone('America/New_York')).toBe(true);
    expect(isValidTimezone('Not/AZone')).toBe(false);
    expect(CURRENCIES).toContain('INR');
    expect(CURRENCIES).toContain('USD');
    expect(CURRENCIES).not.toContain('ZZZZ');
    expect(MAX_UNIT_PRICE).toBeLessThan(10000000);
  });

  test('N1: amountInWords formats INR and USD cleanly', () => {
    expect(amountInWords(561, 'INR')).toBe('Rupees Five Hundred Sixty One Only');
    expect(amountInWords(125.5, 'USD')).toBe('Dollars One Hundred Twenty Five and Fifty Cents Only');
    expect(amountInWords(0, 'INR')).toBe('Rupees Zero Only');
  });

  test('F8/F16: cookie parsing and serialization', () => {
    const serialized = serializeCookie('vf_refresh', 'abc=123', {
      httpOnly: true,
      sameSite: 'Lax',
      path: '/api/v1/auth',
      maxAge: 600,
    });
    expect(serialized).toContain('HttpOnly');
    expect(serialized).toContain('SameSite=Lax');
    expect(serialized).toContain('Path=/api/v1/auth');
    expect(parseCookies('vf_refresh=abc%3D123; other=val')).toEqual({
      vf_refresh: 'abc=123',
      other: 'val',
    });
  });

  test('F4: rate limiter blocks after max attempts with 429 and Retry-After', () => {
    const limiter = createRateLimiter({ windowMs: 60000, max: 3, message: 'Slow down' });
    const req = { ip: '1.2.3.4' };
    const headers = {};
    let statusCode = 200;
    let body = null;
    const res = {
      setHeader: (k, v) => { headers[k] = v; },
      status: (c) => {
        statusCode = c;
        return { json: (b) => { body = b; } };
      },
    };

    let nextCount = 0;
    for (let i = 0; i < 3; i += 1) {
      limiter(req, res, () => { nextCount += 1; });
    }
    expect(nextCount).toBe(3);

    limiter(req, res, () => { nextCount += 1; });
    expect(nextCount).toBe(3);
    expect(statusCode).toBe(429);
    expect(headers['Retry-After']).toBeDefined();
    expect(body.error.code).toBe('RATE_LIMITED');
    expect(body.error.retryAfterSeconds).toBeGreaterThan(0);
  });

  test('F1: env refuses to boot when ENABLE_DEV_OAUTH=true in production', () => {
    const prevEnv = process.env.NODE_ENV;
    const prevFlag = process.env.ENABLE_DEV_OAUTH;
    const prevDb = process.env.DATABASE_URL;
    const prevJwt = process.env.JWT_SECRET;

    jest.resetModules();
    process.env.NODE_ENV = 'production';
    process.env.ENABLE_DEV_OAUTH = 'true';
    process.env.DATABASE_URL = 'postgres://x:y@localhost/z';
    process.env.JWT_SECRET = 'test-secret';

    expect(() => require('../src/config/env')).toThrow(/ENABLE_DEV_OAUTH/);

    // Also test NODE_ENV unset (without .env overriding it) defaults to production
    jest.resetModules();
    jest.doMock('dotenv', () => ({ config: () => ({}) }));
    delete process.env.NODE_ENV;
    process.env.ENABLE_DEV_OAUTH = 'false';
    const loaded = require('../src/config/env');
    expect(loaded.nodeEnv).toBe('production');
    expect(loaded.enableDevOAuth).toBe(false);
    jest.dontMock('dotenv');

    // Restore
    if (prevEnv !== undefined) process.env.NODE_ENV = prevEnv; else delete process.env.NODE_ENV;
    if (prevFlag !== undefined) process.env.ENABLE_DEV_OAUTH = prevFlag; else delete process.env.ENABLE_DEV_OAUTH;
    if (prevDb !== undefined) process.env.DATABASE_URL = prevDb; else delete process.env.DATABASE_URL;
    if (prevJwt !== undefined) process.env.JWT_SECRET = prevJwt; else delete process.env.JWT_SECRET;
  });
});
