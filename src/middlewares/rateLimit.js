// Zero-dependency in-memory rate limiter (F4, F5).
// Supports per-IP or composite keys (e.g., IP + email), sets Retry-After, and cleans stale buckets.

const stores = [];

function createRateLimiter({
  windowMs = 15 * 60 * 1000,
  max = 100,
  keyGenerator = (req) => req.ip || req.socket?.remoteAddress || 'unknown',
  message = 'Too many requests. Please try again later.',
  skipInTest = false,
} = {}) {
  const hits = new Map();
  stores.push({ hits, windowMs });

  const middleware = (req, res, next) => {
    // Allow explicit opt-in testing via process.env.ENABLE_RATE_LIMIT_IN_TEST === 'true'
    if (skipInTest && process.env.NODE_ENV === 'test' && process.env.ENABLE_RATE_LIMIT_IN_TEST !== 'true') {
      return next();
    }

    const now = Date.now();
    const key = String(keyGenerator(req) || 'unknown').toLowerCase();
    let entry = hits.get(key);

    if (!entry || now >= entry.resetAt) {
      entry = { count: 1, resetAt: now + windowMs };
      hits.set(key, entry);
    } else {
      entry.count += 1;
    }

    const remaining = Math.max(0, max - entry.count);
    const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (entry.count > max) {
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message,
          retryAfterSeconds: retryAfterSec,
        },
      });
    }

    return next();
  };

  middleware.resetStore = () => hits.clear();
  return middleware;
}

// Periodic cleanup so memory stays bounded (unref so Node/Jest exits immediately)
const cleanupInterval = setInterval(() => {
  const now = Date.now();
  for (const s of stores) {
    for (const [key, entry] of s.hits.entries()) {
      if (now >= entry.resetAt) s.hits.delete(key);
    }
  }
}, 5 * 60 * 1000);
if (typeof cleanupInterval.unref === 'function') cleanupInterval.unref();

module.exports = { createRateLimiter };
