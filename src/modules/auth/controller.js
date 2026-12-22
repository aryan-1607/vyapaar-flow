const crypto = require('crypto');
const asyncHandler = require('../../utils/asyncHandler');
const env = require('../../config/env');
const ApiError = require('../../utils/ApiError');
const { parseCookies, serializeCookie, appendSetCookie } = require('../../utils/cookies');
const { getTestAccountDirectory } = require('../../utils/testSeedLoader');
const service = require('./service');

const REFRESH_COOKIE = 'vf_refresh';
const OAUTH_NONCE_COOKIE = 'vf_oauth_nonce';
const COOKIE_SECURE =
  env.nodeEnv === 'production' &&
  (env.apiUrl.startsWith('https://') || env.frontendUrl.startsWith('https://'));

function setRefreshCookie(res, refreshToken) {
  appendSetCookie(
    res,
    serializeCookie(REFRESH_COOKIE, refreshToken, {
      httpOnly: true,
      secure: COOKIE_SECURE,
      sameSite: 'Lax',
      path: '/api/v1/auth',
      maxAge: env.refreshTokenDays * 24 * 60 * 60,
    })
  );
}

function clearRefreshCookie(res) {
  appendSetCookie(
    res,
    serializeCookie(REFRESH_COOKIE, '', {
      httpOnly: true,
      secure: COOKIE_SECURE,
      sameSite: 'Lax',
      path: '/api/v1/auth',
      maxAge: 0,
    })
  );
}

function isLocalRequest(req) {
  const ip = req.ip || req.socket?.remoteAddress || '';
  const host = (req.hostname || '').toLowerCase();
  const localIps = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
  return localIps.has(ip) || host === 'localhost' || host === '127.0.0.1';
}

exports.signup = asyncHandler(async (req, res) => {
  const data = await service.signup(req.body, req.headers['user-agent']);
  setRefreshCookie(res, data.refreshToken);
  const { refreshToken, refreshExpiresAt, ...payload } = data;
  res.status(201).json({ success: true, data: payload });
});

exports.login = asyncHandler(async (req, res) => {
  const data = await service.login(req.body, req.headers['user-agent']);
  setRefreshCookie(res, data.refreshToken);
  const { refreshToken, refreshExpiresAt, ...payload } = data;
  res.json({ success: true, data: payload });
});

exports.refresh = asyncHandler(async (req, res) => {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[REFRESH_COOKIE];
  const data = await service.rotateRefreshToken(rawToken, req.headers['user-agent']);
  setRefreshCookie(res, data.refreshToken);
  res.json({
    success: true,
    data: { token: data.token, user: data.user },
  });
});

exports.logout = asyncHandler(async (req, res) => {
  const cookies = parseCookies(req.headers.cookie);
  await service.revokeRefreshToken(cookies[REFRESH_COOKIE]);
  clearRefreshCookie(res);
  res.json({ success: true, data: { loggedOut: true } });
});

exports.logoutAll = asyncHandler(async (req, res) => {
  const data = await service.revokeAllSessions(req.tenantId, req.user.id);
  clearRefreshCookie(res);
  res.json({ success: true, data });
});

exports.forgotPassword = asyncHandler(async (req, res) => {
  await service.forgotPassword(req.body);
  res.json({
    success: true,
    data: {
      sent: true,
      message: 'We have sent a password reset link to your email.',
    },
  });
});

exports.resetPassword = asyncHandler(async (req, res) => {
  const data = await service.resetPassword(req.body);
  clearRefreshCookie(res);
  res.json({ success: true, data });
});

exports.oauthProviders = asyncHandler(async (_req, res) => {
  res.json({ success: true, data: service.getOAuthProviders() });
});

exports.testAccounts = asyncHandler(async (_req, res) => {
  const dir = getTestAccountDirectory();
  if (!dir) {
    throw new ApiError(404, 'Test mode is disabled', 'NOT_FOUND');
  }
  res.json({ success: true, data: dir });
});

exports.oauthStart = asyncHandler(async (req, res) => {
  const { provider } = req.params;
  if (provider !== 'google') {
    throw new ApiError(404, 'Unsupported OAuth provider', 'NOT_FOUND');
  }
  const nonce = crypto.randomBytes(24).toString('hex');
  appendSetCookie(
    res,
    serializeCookie(OAUTH_NONCE_COOKIE, nonce, {
      httpOnly: true,
      secure: COOKIE_SECURE,
      sameSite: 'Lax',
      path: '/api/v1/auth/oauth',
      maxAge: 600,
    })
  );
  const url = service.buildOAuthAuthorizeUrl(provider, { companyName: req.query.companyName, nonce });
  res.redirect(url);
});

exports.oauthCallback = asyncHandler(async (req, res) => {
  const { provider } = req.params;
  const cookies = parseCookies(req.headers.cookie);
  const cookieNonce = cookies[OAUTH_NONCE_COOKIE] || '';

  // Clear nonce cookie immediately
  appendSetCookie(
    res,
    serializeCookie(OAUTH_NONCE_COOKIE, '', {
      httpOnly: true,
      secure: COOKIE_SECURE,
      sameSite: 'Lax',
      path: '/api/v1/auth/oauth',
      maxAge: 0,
    })
  );

  if (provider !== 'google') {
    return res.redirect(`${env.frontendUrl}/oauth/callback#error=${encodeURIComponent('Unsupported sign-in provider')}`);
  }
  if (req.query.error || !req.query.code || !req.query.state) {
    return res.redirect(`${env.frontendUrl}/oauth/callback#error=${encodeURIComponent('Sign-in was cancelled. Please try again.')}`);
  }
  try {
    const data = await service.handleOAuthCallback(provider, {
      code: String(req.query.code),
      state: String(req.query.state),
      cookieNonce,
      userAgent: req.headers['user-agent'],
    });
    setRefreshCookie(res, data.refreshToken);
    return res.redirect(`${env.frontendUrl}/oauth/callback#token=${encodeURIComponent(data.token)}`);
  } catch (err) {
    console.error('[OAuth callback error]', err?.message || err);
    // F16: Generic error on callback redirect
    return res.redirect(`${env.frontendUrl}/oauth/callback#error=${encodeURIComponent('Google sign-in failed. Please try again.')}`);
  }
});

// F1: Dev OAuth sandbox requires explicit ENABLE_DEV_OAUTH=true, non-production mode, localhost, and unconfigured provider
exports.devOAuth = asyncHandler(async (req, res) => {
  const { provider, email, name, companyName } = req.body;
  if (
    !env.enableDevOAuth ||
    env.nodeEnv === 'production' ||
    !isLocalRequest(req) ||
    service.isProviderConfigured(provider)
  ) {
    throw new ApiError(403, 'Dev OAuth sandbox is disabled', 'FORBIDDEN');
  }
  const data = await service.oauthSignIn({
    provider,
    providerId: `dev-${email}`,
    email,
    name,
    companyName,
    emailVerified: true,
    userAgent: req.headers['user-agent'],
  });
  setRefreshCookie(res, data.refreshToken);
  const { refreshToken, refreshExpiresAt, ...payload } = data;
  res.json({ success: true, data: payload });
});

// F11: Serve avatar image separately with HTTP caching
exports.avatar = asyncHandler(async (req, res) => {
  const result = await service.getAvatar(req.params.userId);
  if (!result) {
    throw new ApiError(404, 'Avatar not found', 'NOT_FOUND');
  }
  if (result.kind === 'redirect') {
    return res.redirect(result.url);
  }
  res.setHeader('Content-Type', result.contentType);
  res.setHeader('Cache-Control', 'public, max-age=86400');
  return res.send(result.buffer);
});

exports.me = asyncHandler(async (req, res) => {
  const data = await service.me(req.tenantId, req.user.id);
  res.json({ success: true, data });
});

exports.updateProfile = asyncHandler(async (req, res) => {
  const data = await service.updateProfile(req.tenantId, req.user.id, req.user.role, req.body);
  res.json({ success: true, data });
});

exports.changePassword = asyncHandler(async (req, res) => {
  const data = await service.changePassword(
    req.tenantId,
    req.user.id,
    req.body,
    req.headers['user-agent']
  );
  setRefreshCookie(res, data.refreshToken);
  res.json({ success: true, data: { updated: true, token: data.token } });
});

exports.sendOtp = asyncHandler(async (req, res) => {
  const data = await service.sendOtp(req.tenantId, req.user.id, req.body);
  res.json({ success: true, data });
});

exports.verifyOtp = asyncHandler(async (req, res) => {
  const data = await service.verifyOtp(req.tenantId, req.user.id, req.body);
  res.json({ success: true, data });
});

exports.onboardingOrganization = asyncHandler(async (req, res) => {
  const data = await service.saveOnboardingOrganization(req.tenantId, req.user.id, req.user.role, req.body);
  res.json({ success: true, data });
});

exports.onboardingInventory = asyncHandler(async (req, res) => {
  const data = await service.saveOnboardingInventory(req.tenantId, req.user.id, req.user.role, req.body);
  res.json({ success: true, data });
});
