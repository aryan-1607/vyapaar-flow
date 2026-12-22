const router = require('express').Router();
const validate = require('../../middlewares/validate');
const auth = require('../../middlewares/auth');
const tenant = require('../../middlewares/tenant');
const { createRateLimiter } = require('../../middlewares/rateLimit');
const v = require('./validation');
const c = require('./controller');

// F4/F5: Rate limiters for sensitive auth endpoints
const loginIpLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 40,
  message: 'Too many login attempts from this network. Please wait a few minutes.',
  skipInTest: true,
});

const loginAccountLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyGenerator: (req) => `${req.ip || 'ip'}:${(req.body?.email || '').toLowerCase()}`,
  message: 'Too many failed login attempts. Please try again in 15 minutes.',
  skipInTest: true,
});

const signupLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 15,
  message: 'Too many signup attempts. Please try again later.',
  skipInTest: true,
});

const resetLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Too many password reset requests. Please try again later.',
  skipInTest: true,
});

const otpSendLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 15,
  keyGenerator: (req) => `${req.user?.id || req.ip}`,
  message: 'Too many OTP requests. Please try again later.',
  skipInTest: true,
});

const otpVerifyLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  keyGenerator: (req) => `${req.user?.id || req.ip}`,
  message: 'Too many OTP verification attempts. Please wait a few minutes.',
  skipInTest: true,
});

router.post('/signup', signupLimiter, validate(v.signup), c.signup);
router.post('/login', loginIpLimiter, loginAccountLimiter, validate(v.login), c.login);
router.post('/refresh', c.refresh);
router.post('/logout', c.logout);
router.post('/logout-all', auth, tenant, c.logoutAll);

router.post('/forgot-password', resetLimiter, validate(v.forgotPassword), c.forgotPassword);
router.post('/reset-password', resetLimiter, validate(v.resetPassword), c.resetPassword);

router.get('/oauth/providers', c.oauthProviders);
router.get('/test-accounts', c.testAccounts);
router.post('/oauth/dev', loginIpLimiter, validate(v.devOAuth), c.devOAuth);
router.get('/oauth/:provider', c.oauthStart);
router.get('/oauth/:provider/callback', c.oauthCallback);

// F11: Public avatar image endpoint (UUID only, immutable content cache)
router.get('/avatar/:userId', c.avatar);

router.get('/me', auth, tenant, c.me);
router.patch('/profile', auth, tenant, validate(v.updateProfile), c.updateProfile);
router.patch('/password', auth, tenant, validate(v.changePassword), c.changePassword);

router.post('/otp/send', auth, tenant, otpSendLimiter, validate(v.sendOtp), c.sendOtp);
router.post('/otp/verify', auth, tenant, otpVerifyLimiter, validate(v.verifyOtp), c.verifyOtp);
router.patch('/onboarding/organization', auth, tenant, validate(v.onboardingOrganization), c.onboardingOrganization);
router.patch('/onboarding/inventory', auth, tenant, validate(v.onboardingInventory), c.onboardingInventory);

module.exports = router;
