const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const env = require('./config/env');
const { setupExpressErrorHandler } = require('./config/sentry');
const { createRateLimiter } = require('./middlewares/rateLimit');
const {
  permissionsPolicy,
  createCsrfOriginCheck,
  createArcjetMiddleware,
} = require('./middlewares/security');
const { notFound, errorHandler } = require('./middlewares/error');

const app = express();
app.disable('x-powered-by');

// F4: Honor X-Forwarded-For behind reverse proxy when configured
if (env.trustProxy) {
  app.set('trust proxy', env.trustProxy);
}

// Security headers (CSP, HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy,
// X-Permitted-Cross-Domain-Policies). X-XSS-Protection is intentionally disabled (0) per modern best practice.
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
      connectSrc: ["'self'", 'https:'],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      upgradeInsecureRequests: env.nodeEnv === 'production' ? [] : null,
    },
  },
  hsts: {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true,
  },
  frameguard: { action: 'deny' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  permittedCrossDomainPolicies: { permittedPolicies: 'none' },
  crossOriginResourcePolicy: { policy: 'cross-origin' }, // allow avatar <img> loading across dev origins
}));

// Permissions-Policy header (not set by Helmet v7 by default)
app.use(permissionsPolicy);

// F8: Enable credentials so httpOnly refresh-token cookies work across origins
const allowedOrigins = typeof env.corsOrigin === 'string'
  ? env.corsOrigin.split(',').map((s) => s.trim()).filter(Boolean)
  : env.corsOrigin;

app.use(cors({
  // Never reflect arbitrary origins when credentials: true is enabled
  origin: allowedOrigins === '*' ? false : allowedOrigins,
  credentials: true,
}));

// CSRF origin check for cookie-authenticated state-changing requests
app.use(createCsrfOriginCheck(allowedOrigins));

// Optional Arcjet WAF / bot protection / distributed rate limiting (active when ARCJET_KEY is set)
app.use('/api/v1', createArcjetMiddleware());

// Bill photos for AI document extraction are sent as base64 JSON (up to 5 MB file).
app.use(express.json({ limit: '10mb' }));
if (env.nodeEnv !== 'test') app.use(morgan('dev'));

// F4: General API rate limiter
const generalLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 300,
  message: 'Too many requests. Please slow down and try again.',
  skipInTest: true,
});
app.use('/api/v1', generalLimiter);

app.get('/health', (_req, res) => res.json({ status: 'ok' }));
app.get('/api/health', (_req, res) => {
  res.status(200).json({
    success: true,
    message: 'Server is healthy',
  });
});

app.use('/api/v1/auth', require('./modules/auth/routes'));
app.use('/api/v1/users', require('./modules/users/routes'));
app.use('/api/v1/products', require('./modules/products/routes'));
app.use('/api/v1/customers', require('./modules/customers/routes'));
app.use('/api/v1/inventory', require('./modules/inventory/routes'));
app.use('/api/v1/orders', require('./modules/orders/routes'));
app.use('/api/v1/dashboard', require('./modules/dashboard/routes'));
app.use('/api/v1/ai', require('./modules/ai/routes'));

app.use(notFound);
setupExpressErrorHandler(app);
app.use(errorHandler);

module.exports = app;
