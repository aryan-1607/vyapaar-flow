const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const env = require('./config/env');
const { createRateLimiter } = require('./middlewares/rateLimit');
const { notFound, errorHandler } = require('./middlewares/error');

const app = express();

// F4: Honor X-Forwarded-For behind reverse proxy when configured
if (env.trustProxy) {
  app.set('trust proxy', env.trustProxy);
}

app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' }, // allow avatar <img> loading across dev origins
}));

// F8: Enable credentials so httpOnly refresh-token cookies work across origins
const allowedOrigins = typeof env.corsOrigin === 'string'
  ? env.corsOrigin.split(',').map((s) => s.trim()).filter(Boolean)
  : env.corsOrigin;

app.use(cors({
  origin: allowedOrigins === '*' ? true : allowedOrigins,
  credentials: true,
}));

app.use(express.json({ limit: '2mb' }));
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

app.use('/api/v1/auth', require('./modules/auth/routes'));
app.use('/api/v1/users', require('./modules/users/routes'));
app.use('/api/v1/products', require('./modules/products/routes'));
app.use('/api/v1/customers', require('./modules/customers/routes'));
app.use('/api/v1/inventory', require('./modules/inventory/routes'));
app.use('/api/v1/orders', require('./modules/orders/routes'));
app.use('/api/v1/dashboard', require('./modules/dashboard/routes'));
app.use('/api/v1/ai', require('./modules/ai/routes'));

app.use(notFound);
app.use(errorHandler);
app.get("/api/health", (req, res) => {
    res.status(200).json({
        success: true,
        message: "Server is healthy"
    });
});
module.exports = app;
