const env = require('../config/env');

// 08: Permissions-Policy (not set by Helmet v7 by default)
function permissionsPolicy(_req, res, next) {
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=(), usb=()'
  );
  next();
}

function stripTrailingSlashes(str) {
  let end = str.length;
  while (end > 0 && str.charCodeAt(end - 1) === 47) end -= 1;
  return str.slice(0, end);
}

// CSRF defense-in-depth for cookie-authenticated state-changing requests.
// Verifies that Origin (or Referer) matches an allowed origin when cookies are present.
function createCsrfOriginCheck(allowedOrigins) {
  const allowAll = allowedOrigins === '*' || allowedOrigins === true;
  const originList = Array.isArray(allowedOrigins)
    ? allowedOrigins.map((o) => stripTrailingSlashes(String(o)).toLowerCase())
    : [];

  return function csrfOriginCheck(req, res, next) {
    const method = req.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      return next();
    }

    // Only enforce on requests that carry cookies (Bearer-only API calls are not CSRF-vulnerable)
    if (!req.headers.cookie) {
      return next();
    }

    if (allowAll || originList.length === 0) {
      return next();
    }

    const rawOrigin = req.headers.origin;
    const rawReferer = req.headers.referer;
    let requestOrigin = '';

    if (rawOrigin) {
      requestOrigin = stripTrailingSlashes(String(rawOrigin)).toLowerCase();
    } else if (rawReferer) {
      try {
        requestOrigin = new URL(rawReferer).origin.toLowerCase();
      } catch {
        requestOrigin = '';
      }
    }

    // If neither Origin nor Referer is sent on a cookie-bearing write, skip in test/non-browser clients
    if (!requestOrigin) {
      return next();
    }

    if (!originList.includes(requestOrigin)) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'CSRF_ORIGIN_MISMATCH',
          message: 'Request origin is not allowed.',
        },
      });
    }

    return next();
  };
}

// Optional Arcjet middleware (Shield WAF + Bot detection + distributed rate limiting).
// Uses dynamic import() because @arcjet/node is ESM-first and this repo uses CommonJS.
// Safely no-ops if ARCJET_KEY is not configured or @arcjet/node is not installed yet.
function createArcjetMiddleware() {
  if (!process.env.ARCJET_KEY || env.nodeEnv === 'test') {
    return (_req, _res, next) => next();
  }

  let arcjetClientPromise = null;

  async function getClient() {
    if (!arcjetClientPromise) {
      arcjetClientPromise = (async () => {
        const mod = await import('@arcjet/node');
        const arcjet = mod.default;
        const { shield, detectBot, tokenBucket } = mod;

        const mode = process.env.ARCJET_MODE === 'DRY_RUN' ? 'DRY_RUN' : 'LIVE';

        return arcjet({
          key: process.env.ARCJET_KEY,
          characteristics: ['ip.src'],
          rules: [
            shield({ mode }),
            detectBot({
              mode,
              allow: ['CATEGORY:SEARCH_ENGINE', 'CATEGORY:MONITOR'],
            }),
            tokenBucket({
              mode,
              refillRate: 30,
              interval: 10,
              capacity: 60,
            }),
          ],
        });
      })().catch((err) => {
        console.warn('[Arcjet] Disabled (could not initialize):', err.message);
        return null;
      });
    }
    return arcjetClientPromise;
  }

  return async function arcjetMiddleware(req, res, next) {
    try {
      const aj = await getClient();
      if (!aj) return next();

      const decision = await aj.protect(req, { requested: 1 });
      if (decision.isDenied()) {
        if (decision.reason.isRateLimit()) {
          return res.status(429).json({
            success: false,
            error: {
              code: 'RATE_LIMITED',
              message: 'Too many requests. Please try again later.',
            },
          });
        }
        return res.status(403).json({
          success: false,
          error: {
            code: 'REQUEST_BLOCKED',
            message: 'Request blocked by security policy.',
          },
        });
      }
    } catch (err) {
      console.warn('[Arcjet] Middleware error, failing open:', err.message);
    }
    return next();
  };
}

module.exports = {
  permissionsPolicy,
  createCsrfOriginCheck,
  createArcjetMiddleware,
};
