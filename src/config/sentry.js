const env = require('./env');

let Sentry = null;
let enabled = false;

if (process.env.SENTRY_DSN && env.nodeEnv !== 'test') {
  try {
    Sentry = require('@sentry/node');
    Sentry.init({
      dsn: process.env.SENTRY_DSN,
      environment: env.nodeEnv,
      sendDefaultPii: false,
    });
    enabled = true;
  } catch (err) {
    console.warn('[Sentry] Disabled (could not initialize):', err.message);
  }
}

function setupExpressErrorHandler(app) {
  if (enabled && Sentry && typeof Sentry.setupExpressErrorHandler === 'function') {
    Sentry.setupExpressErrorHandler(app);
  }
}

module.exports = { Sentry, enabled, setupExpressErrorHandler };
