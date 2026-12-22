require('dotenv').config();

// F1: Default to 'production' when NODE_ENV is unset (fail-safe).
const nodeEnv = process.env.NODE_ENV || 'production';
const enableDevOAuth = process.env.ENABLE_DEV_OAUTH === 'true';

// F1: Refuse to boot if dev OAuth sandbox is enabled in production.
if (nodeEnv === 'production' && enableDevOAuth) {
  throw new Error('SECURITY ERROR: ENABLE_DEV_OAUTH cannot be enabled when NODE_ENV=production');
}

const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv,
  enableDevOAuth,
  // Test-only demo companies flag (TEST=true seeds/exposes 3 demo companies; always disabled in production)
  testMode: process.env.TEST === 'true' && nodeEnv !== 'production',
  requireEmailVerification: process.env.REQUIRE_EMAIL_VERIFICATION === 'true',
  trustProxy: process.env.TRUST_PROXY === 'true' ? 1 : process.env.TRUST_PROXY || false,
  databaseUrl: process.env.DATABASE_URL,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '15m',
  refreshTokenDays: Number(process.env.REFRESH_TOKEN_DAYS || 7),
  bcryptRounds: Number(process.env.BCRYPT_ROUNDS || 10),
  corsOrigin: process.env.CORS_ORIGIN || (nodeEnv === 'development' ? 'http://localhost:5173' : false),
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  apiUrl: process.env.API_URL || `http://localhost:${Number(process.env.PORT || 4000)}`,
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
  smtpHost: process.env.SMTP_HOST || 'smtp.gmail.com',
  smtpPort: Number(process.env.SMTP_PORT || 587),
  smtpSecure: process.env.SMTP_SECURE === 'true',
  smtpUser: process.env.SMTP_USER || '',
  smtpPass: process.env.SMTP_PASS || '',
  smtpFrom: process.env.SMTP_FROM || process.env.SMTP_USER || '',
  resendApiKey: process.env.RESEND_API_KEY || '',
  // Optional LLM API key for AI Assistant synthesis (falls back to safe deterministic tool engine)
  openaiApiKey: process.env.OPENAI_API_KEY || '',
};

for (const k of ['databaseUrl', 'jwtSecret']) {
  if (!env[k]) throw new Error(`Missing required env var for "${k}" (check .env)`);
}

module.exports = env;
