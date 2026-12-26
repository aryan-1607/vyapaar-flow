const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const env = require('../../config/env');
const { query, withTransaction } = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { sendOtpEmail, sendPasswordResetEmail, isEmailConfigured } = require('./mailer');

const DUMMY_HASH = bcrypt.hashSync('dummy-password', 10);
const OTP_COOLDOWN_SECONDS = 60;
const OTP_MAX_PER_HOUR = 5;
const OTP_MAX_ATTEMPTS = 5;

const slugify = (s) => {
  const cleaned = s.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  let start = 0;
  let end = cleaned.length;
  while (start < end && cleaned.charCodeAt(start) === 45) start += 1;
  while (end > start && cleaned.charCodeAt(end - 1) === 45) end -= 1;
  return cleaned.slice(start, end).slice(0, 40) || 'org';
};

const sha256 = (val) => crypto.createHash('sha256').update(String(val)).digest('hex');

// F14: Salted/peppered HMAC for OTP + constant-time compare
const hashOtp = (otp, userId) =>
  crypto.createHmac('sha256', env.jwtSecret).update(`${userId}:${String(otp)}`).digest('hex');

const safeEqualHex = (a, b) => {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
};

function signAccessToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      tid: user.tenant_id,
      role: user.role,
      tv: Number(user.token_version || 1),
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

exports.signAccessToken = signAccessToken;

const publicUser = (u) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role,
  tenantId: u.tenant_id,
});

// F8: Issue a cryptographically random refresh token stored as SHA-256 hash
exports.issueRefreshToken = async (userId, tenantId, userAgent = null) => {
  const raw = crypto.randomBytes(32).toString('hex');
  const hash = sha256(raw);
  const expiresAt = new Date(Date.now() + env.refreshTokenDays * 24 * 60 * 60 * 1000);
  await query(
    `INSERT INTO refresh_tokens (user_id, tenant_id, token_hash, expires_at, user_agent)
     VALUES ($1, $2, $3, $4, $5)`,
    [userId, tenantId, hash, expiresAt, userAgent ? String(userAgent).slice(0, 250) : null]
  );
  return { refreshToken: raw, expiresAt };
};

exports.rotateRefreshToken = async (rawToken, userAgent = null) => {
  if (!rawToken || typeof rawToken !== 'string') {
    throw new ApiError(401, 'Missing refresh token', 'UNAUTHORIZED');
  }
  const hash = sha256(rawToken);

  return withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT rt.id, rt.user_id, rt.tenant_id, rt.expires_at, rt.revoked_at,
              u.role, u.is_active, u.token_version, u.name, u.email,
              t.status AS tenant_status, t.name AS tenant_name, t.slug AS tenant_slug, t.plan
         FROM refresh_tokens rt
         JOIN users u ON u.id = rt.user_id
         JOIN tenants t ON t.id = rt.tenant_id
        WHERE rt.token_hash = $1
        FOR UPDATE`,
      [hash]
    );
    const row = rows[0];
    if (!row || row.revoked_at || new Date(row.expires_at).getTime() < Date.now()) {
      throw new ApiError(401, 'Session expired. Please log in again.', 'UNAUTHORIZED');
    }
    if (!row.is_active) {
      throw new ApiError(401, 'Your account is deactivated', 'UNAUTHORIZED');
    }
    if (row.tenant_status !== 'active') {
      throw new ApiError(403, 'Organization is suspended', 'TENANT_INACTIVE');
    }

    // Rotate: revoke old refresh token and issue a fresh one
    await client.query('UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1', [row.id]);
    const newRaw = crypto.randomBytes(32).toString('hex');
    const newHash = sha256(newRaw);
    const expiresAt = new Date(Date.now() + env.refreshTokenDays * 24 * 60 * 60 * 1000);
    await client.query(
      `INSERT INTO refresh_tokens (user_id, tenant_id, token_hash, expires_at, user_agent)
       VALUES ($1, $2, $3, $4, $5)`,
      [row.user_id, row.tenant_id, newHash, expiresAt, userAgent ? String(userAgent).slice(0, 250) : null]
    );

    const user = {
      id: row.user_id,
      tenant_id: row.tenant_id,
      role: row.role,
      name: row.name,
      email: row.email,
      token_version: row.token_version,
    };
    return {
      token: signAccessToken(user),
      refreshToken: newRaw,
      expiresAt,
      user: publicUser(user),
    };
  });
};

exports.revokeRefreshToken = async (rawToken) => {
  if (!rawToken) return;
  await query('UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL', [
    sha256(rawToken),
  ]);
};

exports.revokeAllSessions = async (tenantId, userId) => {
  await withTransaction(async (client) => {
    await client.query(
      'UPDATE users SET token_version = token_version + 1, updated_at = now() WHERE id = $1 AND tenant_id = $2',
      [userId, tenantId]
    );
    await client.query(
      'UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND tenant_id = $2 AND revoked_at IS NULL',
      [userId, tenantId]
    );
  });
  return { loggedOutAll: true };
};

exports.isProviderConfigured = (provider) => {
  if (provider === 'google') return Boolean(env.googleClientId && env.googleClientSecret);
  return false;
};

exports.getOAuthProviders = () => {
  // F1: Dev sandbox is strictly gated by explicit flag AND non-production mode
  const devAllowed = env.enableDevOAuth && env.nodeEnv !== 'production';
  const googleConfigured = exports.isProviderConfigured('google');
  return {
    google: { configured: googleConfigured, devDemo: devAllowed && !googleConfigured },
  };
};

// Tenant + Owner in a single transaction
exports.signup = async ({ companyName, ownerName, email, phone, password }, userAgent = null) => {
  const exists = await query('SELECT 1 FROM users WHERE lower(email) = $1', [email]);
  if (exists.rowCount) throw new ApiError(409, 'Email already registered', 'EMAIL_TAKEN');

  const passwordHash = await bcrypt.hash(password, env.bcryptRounds);
  const orgName = (companyName && companyName.trim()) || `${ownerName.trim()}'s Workspace`;
  const slug = `${slugify(orgName)}-${crypto.randomBytes(3).toString('hex')}`;
  const cleanPhone = phone && phone.trim() ? phone.trim() : null;

  const { tenant, user } = await withTransaction(async (client) => {
    const t = await client.query(
      `INSERT INTO tenants (name, slug) VALUES ($1, $2) RETURNING id, name, slug, plan, status`,
      [orgName, slug]
    );
    const u = await client.query(
      `INSERT INTO users (tenant_id, name, email, phone, password_hash, role, token_version, last_login_at)
       VALUES ($1, $2, $3, $4, $5, 'owner', 1, now())
       RETURNING id, tenant_id, name, email, phone, role, token_version`,
      [t.rows[0].id, ownerName, email, cleanPhone, passwordHash]
    );
    return { tenant: t.rows[0], user: u.rows[0] };
  });

  const refresh = await exports.issueRefreshToken(user.id, user.tenant_id, userAgent);
  return {
    token: signAccessToken(user),
    refreshToken: refresh.refreshToken,
    refreshExpiresAt: refresh.expiresAt,
    user: publicUser(user),
    tenant,
  };
};

exports.login = async ({ email, password }, userAgent = null) => {
  const { rows } = await query(
    `SELECT u.id, u.tenant_id, u.name, u.email, u.role, u.password_hash, u.is_active, u.token_version,
            t.status AS tenant_status, t.name AS tenant_name, t.slug AS tenant_slug, t.plan
       FROM users u JOIN tenants t ON t.id = u.tenant_id
      WHERE lower(u.email) = $1`,
    [email]
  );
  const u = rows[0];
  if (!u) {
    await bcrypt.compare(password, DUMMY_HASH);
    throw new ApiError(404, 'Email is not registered yet. Please create an account first.', 'EMAIL_NOT_REGISTERED');
  }
  const ok = u.password_hash ? await bcrypt.compare(password, u.password_hash) : false;
  if (!ok) {
    if (!u.password_hash) await bcrypt.compare(password, DUMMY_HASH);
    throw new ApiError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
  }
  // TEST=false: hide/block demo test companies from being fetched or logged into
  if (!env.testMode && String(u.tenant_slug || '').startsWith('vf-test-')) {
    throw new ApiError(403, 'Test demo companies are disabled (set TEST=true in .env to enable).', 'TEST_MODE_DISABLED');
  }
  if (!u.is_active) throw new ApiError(403, 'Your account is deactivated', 'USER_INACTIVE');
  if (u.tenant_status !== 'active') throw new ApiError(403, 'Organization is suspended', 'TENANT_INACTIVE');

  await query('UPDATE users SET last_login_at = now() WHERE id = $1', [u.id]);
  const refresh = await exports.issueRefreshToken(u.id, u.tenant_id, userAgent);

  return {
    token: signAccessToken(u),
    refreshToken: refresh.refreshToken,
    refreshExpiresAt: refresh.expiresAt,
    user: publicUser(u),
    tenant: { id: u.tenant_id, name: u.tenant_name, slug: u.tenant_slug, plan: u.plan },
  };
};

// Shared OAuth sign-in with F3 (email_verified from Google) & F7 (pre-hijack protection)
exports.oauthSignIn = async ({
  provider,
  providerId,
  email,
  name,
  avatarUrl = null,
  companyName = null,
  emailVerified = false,
  userAgent = null,
}) => {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail) {
    throw new ApiError(400, `${provider} account did not provide an email`, 'VALIDATION_ERROR');
  }

  // 1. Check by already-linked oauth account first
  const byOAuth = await query(
    `SELECT u.id, u.tenant_id, u.name, u.email, u.role, u.is_active, u.avatar_url,
            u.email_verified, u.token_version, u.password_hash,
            t.status AS tenant_status, t.name AS tenant_name, t.slug AS tenant_slug, t.plan
       FROM user_oauth_accounts oa
       JOIN users u ON u.id = oa.user_id
       JOIN tenants t ON t.id = u.tenant_id
      WHERE oa.provider = $1 AND oa.provider_id = $2`,
    [provider, providerId]
  );

  let existing = byOAuth.rows[0];
  let matchedByEmail = false;

  if (!existing) {
    // F7: Only link to an existing email account when provider verifies email ownership
    if (!emailVerified) {
      throw new ApiError(
        403,
        'Your OAuth provider did not verify this email address.',
        'EMAIL_NOT_VERIFIED'
      );
    }
    const byEmail = await query(
      `SELECT u.id, u.tenant_id, u.name, u.email, u.role, u.is_active, u.avatar_url,
              u.email_verified, u.token_version, u.password_hash,
              t.status AS tenant_status, t.name AS tenant_name, t.slug AS tenant_slug, t.plan
         FROM users u
         JOIN tenants t ON t.id = u.tenant_id
        WHERE lower(u.email) = $1`,
      [normalizedEmail]
    );
    existing = byEmail.rows[0];
    matchedByEmail = Boolean(existing);
  }

  if (existing) {
    if (!existing.is_active) throw new ApiError(403, 'Your account is deactivated', 'USER_INACTIVE');
    if (existing.tenant_status !== 'active') throw new ApiError(403, 'Organization is suspended', 'TENANT_INACTIVE');

    let nextTokenVersion = Number(existing.token_version || 1);

    await withTransaction(async (client) => {
      await client.query(
        `INSERT INTO user_oauth_accounts (user_id, provider, provider_id)
         VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [existing.id, provider, providerId]
      );

      // F7: Pre-hijacking protection!
      // If an unverified password account already existed with this email and a verified Google user signs in,
      // clear the untrusted password hash and invalidate prior sessions.
      const clearUntrustedPassword = matchedByEmail && !existing.email_verified && Boolean(existing.password_hash);
      if (clearUntrustedPassword) {
        nextTokenVersion += 1;
        await client.query(
          `UPDATE users
              SET password_hash = NULL,
                  email_verified = true,
                  token_version = token_version + 1,
                  last_login_at = now(),
                  updated_at = now()
            WHERE id = $1`,
          [existing.id]
        );
        await client.query(
          'UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL',
          [existing.id]
        );
      } else {
        const shouldVerify = emailVerified && !existing.email_verified;
        await client.query(
          `UPDATE users
              SET email_verified = CASE WHEN $2 THEN true ELSE email_verified END,
                  avatar_url = COALESCE(avatar_url, $3),
                  last_login_at = now(),
                  updated_at = now()
            WHERE id = $1`,
          [existing.id, shouldVerify, avatarUrl || null]
        );
      }
    });

    const userForToken = { ...existing, token_version: nextTokenVersion };
    const refresh = await exports.issueRefreshToken(existing.id, existing.tenant_id, userAgent);

    return {
      token: signAccessToken(userForToken),
      refreshToken: refresh.refreshToken,
      refreshExpiresAt: refresh.expiresAt,
      user: publicUser(existing),
      tenant: {
        id: existing.tenant_id,
        name: existing.tenant_name,
        slug: existing.tenant_slug,
        plan: existing.plan,
      },
    };
  }

  // New user -> create Tenant + Owner + OAuth link
  const orgName = (companyName && companyName.trim()) || `${name}'s Workspace`;
  const slug = `${slugify(orgName)}-${crypto.randomBytes(3).toString('hex')}`;

  const { tenant, user } = await withTransaction(async (client) => {
    const t = await client.query(
      `INSERT INTO tenants (name, slug) VALUES ($1, $2) RETURNING id, name, slug, plan, status`,
      [orgName, slug]
    );
    const u = await client.query(
      `INSERT INTO users (tenant_id, name, email, password_hash, role, avatar_url, email_verified, token_version, last_login_at)
       VALUES ($1, $2, $3, NULL, 'owner', $4, $5, 1, now())
       RETURNING id, tenant_id, name, email, role, token_version`,
      [t.rows[0].id, name.trim(), normalizedEmail, avatarUrl || null, Boolean(emailVerified)]
    );
    await client.query(
      `INSERT INTO user_oauth_accounts (user_id, provider, provider_id) VALUES ($1, $2, $3)`,
      [u.rows[0].id, provider, providerId]
    );
    return { tenant: t.rows[0], user: u.rows[0] };
  });

  const refresh = await exports.issueRefreshToken(user.id, user.tenant_id, userAgent);
  return {
    token: signAccessToken(user),
    refreshToken: refresh.refreshToken,
    refreshExpiresAt: refresh.expiresAt,
    user: publicUser(user),
    tenant,
  };
};

// F16: State bound to random nonce (verified against httpOnly cookie)
exports.buildOAuthAuthorizeUrl = (provider, { companyName, nonce } = {}) => {
  if (!exports.isProviderConfigured(provider)) {
    throw new ApiError(503, `${provider} OAuth is not configured on the server`, 'OAUTH_NOT_CONFIGURED');
  }

  const state = jwt.sign(
    { provider, companyName: companyName || null, nonce: nonce || '' },
    env.jwtSecret,
    { expiresIn: '10m' }
  );
  const redirectUri = `${env.apiUrl}/api/v1/auth/oauth/${provider}/callback`;

  const params = new URLSearchParams({
    client_id: env.googleClientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
};

exports.handleOAuthCallback = async (provider, { code, state, cookieNonce, userAgent = null }) => {
  if (!exports.isProviderConfigured(provider)) {
    throw new ApiError(503, 'OAuth is not configured', 'OAUTH_NOT_CONFIGURED');
  }

  let decoded;
  try {
    decoded = jwt.verify(state, env.jwtSecret);
  } catch {
    throw new ApiError(400, 'Invalid or expired OAuth session', 'VALIDATION_ERROR');
  }
  if (decoded.provider !== provider) {
    throw new ApiError(400, 'OAuth provider mismatch', 'VALIDATION_ERROR');
  }

  // F16: Verify CSRF nonce cookie matches signed state nonce
  if (!cookieNonce || !decoded.nonce || decoded.nonce.length !== cookieNonce.length) {
    throw new ApiError(400, 'OAuth session check failed', 'VALIDATION_ERROR');
  }
  if (!crypto.timingSafeEqual(Buffer.from(decoded.nonce), Buffer.from(cookieNonce))) {
    throw new ApiError(400, 'OAuth session check failed', 'VALIDATION_ERROR');
  }

  const redirectUri = `${env.apiUrl}/api/v1/auth/oauth/${provider}/callback`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: env.googleClientId,
      client_secret: env.googleClientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });
  const tokenJson = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new ApiError(401, 'Google authentication failed', 'UNAUTHORIZED');
  }

  const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
  });
  const profile = await userRes.json().catch(() => ({}));
  if (!userRes.ok || !profile.sub || !profile.email) {
    throw new ApiError(401, 'Could not fetch Google profile', 'UNAUTHORIZED');
  }

  // F3 / F16: Respect Google's email_verified claim
  const isGoogleVerified = profile.email_verified === true || profile.email_verified === 'true';

  return exports.oauthSignIn({
    provider: 'google',
    providerId: profile.sub,
    email: profile.email,
    name: profile.name || profile.email.split('@')[0],
    avatarUrl: profile.picture || null,
    companyName: decoded.companyName,
    emailVerified: isGoogleVerified,
    userAgent,
  });
};

// F11: Serve base64-stored avatars from a dedicated cached endpoint instead of bloating /me
exports.getAvatar = async (userId) => {
  const { rows } = await query('SELECT avatar_url FROM users WHERE id = $1', [userId]);
  const raw = rows[0]?.avatar_url;
  if (!raw) return null;

  const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/i.exec(raw);
  if (match) {
    const contentType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
    return { kind: 'binary', contentType, buffer: Buffer.from(match[2], 'base64') };
  }
  if (/^https?:\/\//i.test(raw)) {
    return { kind: 'redirect', url: raw };
  }
  return null;
};

exports.me = async (tenantId, userId) => {
  const { rows } = await query(
    `SELECT u.id, u.tenant_id, u.name, u.email, u.pending_email, u.role,
            u.phone, u.phone_verified, u.email_verified, u.job_title, u.bio,
            u.avatar_url, u.must_change_password, u.theme, u.updated_at,
            (u.password_hash IS NOT NULL) AS has_password,
            t.name AS tenant_name, t.plan,
            t.legal_name, t.industry, t.business_size, t.country, t.state, t.city,
            t.address_line1, t.address_line2, t.postal_code, t.tax_id, t.website,
            t.currency, t.language, t.timezone, t.inventory_start_date, t.fiscal_year,
            t.valuation_method, t.inventory_type, t.inventory_capabilities,
            t.sku_scale, t.sales_channels, t.onboarding_completed,
            COALESCE(
              (SELECT array_agg(oa.provider ORDER BY oa.provider)
                 FROM user_oauth_accounts oa
                WHERE oa.user_id = u.id),
              '{}'
            ) AS linked_providers
       FROM users u JOIN tenants t ON t.id = u.tenant_id
      WHERE u.id = $1 AND u.tenant_id = $2`,
    [userId, tenantId]
  );
  if (!rows[0]) throw new ApiError(404, 'User not found', 'NOT_FOUND');
  const r = rows[0];

  // F11: Never inline huge base64 data URIs in /me response
  let avatarUrl = r.avatar_url || '';
  if (avatarUrl.startsWith('data:image/')) {
    const version = r.updated_at ? new Date(r.updated_at).getTime() : Date.now();
    avatarUrl = `/api/v1/auth/avatar/${r.id}?v=${version}`;
  }

  return {
    ...publicUser(r),
    pendingEmail: r.pending_email || '',
    phone: r.phone || '',
    phoneVerified: Boolean(r.phone_verified),
    emailVerified: Boolean(r.email_verified),
    emailVerificationRequired: env.requireEmailVerification,
    emailConfigured: isEmailConfigured(),
    mustChangePassword: Boolean(r.must_change_password),
    jobTitle: r.job_title || '',
    bio: r.bio || '',
    avatarUrl,
    theme: r.theme === 'light' ? 'light' : 'dark',
    hasPassword: r.has_password,
    linkedProviders: r.linked_providers || [],
    tenantName: r.tenant_name,
    plan: r.plan,
    onboardingCompleted: Boolean(r.onboarding_completed),
    organization: {
      name: r.tenant_name,
      legalName: r.legal_name || '',
      industry: r.industry || '',
      businessSize: r.business_size || '',
      country: r.country || 'India',
      state: r.state || '',
      city: r.city || '',
      addressLine1: r.address_line1 || '',
      addressLine2: r.address_line2 || '',
      postalCode: r.postal_code || '',
      taxId: r.tax_id || '',
      website: r.website || '',
      currency: r.currency || 'INR',
      language: r.language || 'English (India)',
      timezone: r.timezone || 'Asia/Kolkata',
      inventoryStartDate: r.inventory_start_date ? String(r.inventory_start_date).slice(0, 10) : '',
      fiscalYear: r.fiscal_year || 'April - March',
      valuationMethod: r.valuation_method || 'FIFO',
      inventoryType: r.inventory_type || '',
      inventoryCapabilities: r.inventory_capabilities || [],
      skuScale: r.sku_scale || '',
      salesChannels: r.sales_channels || [],
    },
  };
};

exports.updateProfile = async (tenantId, userId, role, data) => {
  if (data.companyName !== undefined && !['owner', 'admin'].includes(role)) {
    throw new ApiError(403, 'Only owner or admin can update company name', 'FORBIDDEN');
  }

  const currentRes = await query('SELECT email, pending_email FROM users WHERE id = $1 AND tenant_id = $2', [
    userId,
    tenantId,
  ]);
  if (!currentRes.rows[0]) throw new ApiError(404, 'User not found', 'NOT_FOUND');
  const currentEmail = String(currentRes.rows[0].email || '').toLowerCase();

  let newPendingEmail = undefined;
  if (data.email !== undefined) {
    const requested = String(data.email).trim().toLowerCase();
    if (requested !== currentEmail) {
      const dup = await query('SELECT 1 FROM users WHERE lower(email) = $1 AND id <> $2', [requested, userId]);
      if (dup.rowCount) throw new ApiError(409, 'Email already registered', 'EMAIL_TAKEN');
      // F6: Keep current email verified until new email is confirmed via OTP
      newPendingEmail = requested;
    } else {
      newPendingEmail = null;
    }
  }

  await withTransaction(async (client) => {
    const colMap = {
      name: 'name',
      phone: 'phone',
      jobTitle: 'job_title',
      bio: 'bio',
      theme: 'theme',
    };
    const sets = [];
    const params = [];

    for (const [k, col] of Object.entries(colMap)) {
      if (data[k] !== undefined) {
        params.push(data[k] === '' ? null : data[k]);
        sets.push(`${col} = $${params.length}`);
      }
    }

    // F11: Ignore proxy URL echo-backs so existing base64 avatar isn't overwritten with its own route path
    if (data.avatarUrl !== undefined) {
      const isEchoProxy =
        typeof data.avatarUrl === 'string' && data.avatarUrl.startsWith(`/api/v1/auth/avatar/${userId}`);
      if (!isEchoProxy) {
        params.push(data.avatarUrl === '' ? null : data.avatarUrl);
        sets.push(`avatar_url = $${params.length}`);
      }
    }

    if (newPendingEmail !== undefined) {
      params.push(newPendingEmail);
      sets.push(`pending_email = $${params.length}`);
    }

    if (sets.length) {
      params.push(userId, tenantId);
      await client.query(
        `UPDATE users SET ${sets.join(', ')}, updated_at = now()
          WHERE id = $${params.length - 1} AND tenant_id = $${params.length}`,
        params
      );
    }
    if (data.companyName !== undefined) {
      await client.query('UPDATE tenants SET name = $2, updated_at = now() WHERE id = $1', [
        tenantId,
        data.companyName,
      ]);
    }
  });

  return exports.me(tenantId, userId);
};

// F2: Wrong current password returns 400 WRONG_CURRENT_PASSWORD (never 401 so user isn't logged out)
// F8: Bumps token_version & revokes old refresh tokens, returns a fresh session pair for the caller
exports.changePassword = async (tenantId, userId, { currentPassword, newPassword }, userAgent = null) => {
  const { rows } = await query(
    'SELECT id, tenant_id, role, password_hash, token_version FROM users WHERE id = $1 AND tenant_id = $2',
    [userId, tenantId]
  );
  if (!rows[0]) throw new ApiError(404, 'User not found', 'NOT_FOUND');

  if (rows[0].password_hash) {
    const ok = currentPassword ? await bcrypt.compare(currentPassword, rows[0].password_hash) : false;
    if (!ok) {
      throw new ApiError(400, 'Current password is incorrect', 'WRONG_CURRENT_PASSWORD');
    }
  }

  const hash = await bcrypt.hash(newPassword, env.bcryptRounds);
  const updatedUser = await withTransaction(async (client) => {
    const u = await client.query(
      `UPDATE users
          SET password_hash = $3,
              must_change_password = false,
              token_version = token_version + 1,
              updated_at = now()
        WHERE id = $1 AND tenant_id = $2
        RETURNING id, tenant_id, role, token_version`,
      [userId, tenantId, hash]
    );
    await client.query(
      'UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND tenant_id = $2 AND revoked_at IS NULL',
      [userId, tenantId]
    );
    return u.rows[0];
  });

  const refresh = await exports.issueRefreshToken(updatedUser.id, updatedUser.tenant_id, userAgent);
  return {
    updated: true,
    token: signAccessToken(updatedUser),
    refreshToken: refresh.refreshToken,
    refreshExpiresAt: refresh.expiresAt,
  };
};

// N4: Forgot password — verify user exists and send reset link
exports.forgotPassword = async ({ email }) => {
  const { rows } = await query(
    'SELECT id, name, email, is_active FROM users WHERE lower(email) = $1',
    [email]
  );
  const user = rows[0];
  if (!user) {
    throw new ApiError(404, 'Email is not registered yet. Please create an account first.', 'EMAIL_NOT_REGISTERED');
  }
  if (!user.is_active) {
    throw new ApiError(403, 'Your account is deactivated. Please contact your admin.', 'USER_INACTIVE');
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = sha256(rawToken);
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000); // 30 min

  await query(
    'UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL',
    [user.id]
  );
  await query(
    `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [user.id, tokenHash, expiresAt]
  );

  const resetUrl = `${env.frontendUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
  if (env.nodeEnv === 'development') {
    console.log(`[DEV] Password reset link for ${user.email}: ${resetUrl}`);
  }
  try {
    await sendPasswordResetEmail(user.email, resetUrl, user.name);
  } catch (err) {
    // Clean up token if email delivery failed so DB doesn't hold unusable tokens
    await query('DELETE FROM password_reset_tokens WHERE token_hash = $1', [tokenHash]).catch(() => {});
    if (err.code === 'EMAIL_NOT_CONFIGURED' || err.code === 'EMAIL_DELIVERY_FAILED') {
      throw err;
    }
    throw err;
  }

  return { sent: true };
};

// N4: Reset password using single-use token (invalidates all old sessions via token_version)
exports.resetPassword = async ({ token, newPassword }) => {
  const hash = sha256(token);
  const passwordHash = await bcrypt.hash(newPassword, env.bcryptRounds);

  await withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT id, user_id, expires_at, used_at
         FROM password_reset_tokens
        WHERE token_hash = $1
        FOR UPDATE`,
      [hash]
    );
    const rt = rows[0];
    if (!rt || rt.used_at || new Date(rt.expires_at).getTime() < Date.now()) {
      throw new ApiError(400, 'This password reset link is invalid or has expired.', 'INVALID_RESET_TOKEN');
    }

    await client.query('UPDATE password_reset_tokens SET used_at = now() WHERE id = $1', [rt.id]);
    await client.query(
      `UPDATE users
          SET password_hash = $2,
              must_change_password = false,
              token_version = token_version + 1,
              updated_at = now()
        WHERE id = $1`,
      [rt.user_id, passwordHash]
    );
    await client.query(
      'UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL',
      [rt.user_id]
    );
  });

  return { reset: true };
};

// F4, F5, F14: Cooldown + hourly limit + send email before persisting OTP hash
exports.sendOtp = async (tenantId, userId, { email } = {}) => {
  const { rows } = await query(
    `SELECT name, email, pending_email, otp_last_sent_at, otp_send_count_hour, otp_hour_window_start
       FROM users
      WHERE id = $1 AND tenant_id = $2`,
    [userId, tenantId]
  );
  const user = rows[0];
  if (!user) throw new ApiError(404, 'User not found', 'NOT_FOUND');

  // Cooldown check (60s)
  if (user.otp_last_sent_at) {
    const elapsedSec = (Date.now() - new Date(user.otp_last_sent_at).getTime()) / 1000;
    if (elapsedSec < OTP_COOLDOWN_SECONDS) {
      const retryAfter = Math.ceil(OTP_COOLDOWN_SECONDS - elapsedSec);
      const err = new ApiError(
        429,
        `Please wait ${retryAfter} seconds before requesting another OTP.`,
        'RATE_LIMITED'
      );
      err.retryAfterSeconds = retryAfter;
      throw err;
    }
  }

  // Hourly quota check
  const now = Date.now();
  const windowStart = user.otp_hour_window_start ? new Date(user.otp_hour_window_start).getTime() : 0;
  const inSameWindow = now - windowStart < 60 * 60 * 1000;
  const currentCount = inSameWindow ? Number(user.otp_send_count_hour || 0) : 0;
  if (currentCount >= OTP_MAX_PER_HOUR) {
    throw new ApiError(429, 'Too many OTP requests this hour. Please try again later.', 'RATE_LIMITED');
  }

  // Default to pending_email (F6) or user's current email
  const targetEmail =
    (email && String(email).trim().toLowerCase()) ||
    (user.pending_email && String(user.pending_email).trim().toLowerCase()) ||
    String(user.email).toLowerCase();

  if (targetEmail !== String(user.email).toLowerCase()) {
    const dup = await query('SELECT 1 FROM users WHERE lower(email) = $1 AND id <> $2', [targetEmail, userId]);
    if (dup.rowCount) throw new ApiError(409, 'Email already registered', 'EMAIL_TAKEN');
  }

  const otp = String(crypto.randomInt(0, 100000000)).padStart(8, '0');
  const otpHash = hashOtp(otp, userId);

  // F14: Deliver email FIRST; only save OTP hash if sending succeeds
  await sendOtpEmail(targetEmail, otp, user.name);

  await query(
    `UPDATE users
        SET otp_code_hash = $3,
            otp_email = $4,
            otp_expires_at = now() + interval '10 minutes',
            otp_attempts = 0,
            otp_last_sent_at = now(),
            otp_hour_window_start = CASE WHEN $5 THEN otp_hour_window_start ELSE now() END,
            otp_send_count_hour = $6,
            updated_at = now()
      WHERE id = $1 AND tenant_id = $2`,
    [userId, tenantId, otpHash, targetEmail, inSameWindow, currentCount + 1]
  );

  return {
    sent: true,
    email: targetEmail,
    expiresInSeconds: 600,
    cooldownSeconds: OTP_COOLDOWN_SECONDS,
  };
};

// F4, F6, F14: Attempt counter (max 5 -> invalidate) + constant-time HMAC compare + apply pending email
exports.verifyOtp = async (tenantId, userId, { otp }) => {
  const { rows } = await query(
    `SELECT otp_code_hash, otp_expires_at, otp_email, otp_attempts
       FROM users
      WHERE id = $1 AND tenant_id = $2`,
    [userId, tenantId]
  );
  const row = rows[0];
  if (!row) throw new ApiError(404, 'User not found', 'NOT_FOUND');
  if (!row.otp_code_hash || !row.otp_expires_at) {
    throw new ApiError(400, 'Please request a new 8-digit OTP first', 'VALIDATION_ERROR');
  }
  if (new Date(row.otp_expires_at).getTime() < Date.now()) {
    await query(
      'UPDATE users SET otp_code_hash = NULL, otp_expires_at = NULL, otp_attempts = 0 WHERE id = $1 AND tenant_id = $2',
      [userId, tenantId]
    );
    throw new ApiError(400, 'OTP has expired. Please request a new one.', 'VALIDATION_ERROR');
  }

  const expectedHash = row.otp_code_hash;
  const candidateHash = hashOtp(otp, userId);

  if (!safeEqualHex(candidateHash, expectedHash)) {
    const nextAttempts = Number(row.otp_attempts || 0) + 1;
    if (nextAttempts >= OTP_MAX_ATTEMPTS) {
      await query(
        `UPDATE users
            SET otp_code_hash = NULL,
                otp_expires_at = NULL,
                otp_email = NULL,
                otp_attempts = 0,
                updated_at = now()
          WHERE id = $1 AND tenant_id = $2`,
        [userId, tenantId]
      );
      throw new ApiError(
        400,
        'Too many incorrect attempts. This OTP has been invalidated — please request a new one.',
        'OTP_INVALIDATED'
      );
    }
    await query(
      'UPDATE users SET otp_attempts = $3, updated_at = now() WHERE id = $1 AND tenant_id = $2',
      [userId, tenantId, nextAttempts]
    );
    const remaining = OTP_MAX_ATTEMPTS - nextAttempts;
    throw new ApiError(
      400,
      `Invalid 8-digit OTP. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
      'VALIDATION_ERROR'
    );
  }

  // Re-check uniqueness of target email before applying
  if (row.otp_email) {
    const dup = await query('SELECT 1 FROM users WHERE lower(email) = $1 AND id <> $2', [
      String(row.otp_email).toLowerCase(),
      userId,
    ]);
    if (dup.rowCount) {
      throw new ApiError(409, 'Email is already in use by another account', 'EMAIL_TAKEN');
    }
  }

  await query(
    `UPDATE users
        SET email = COALESCE(otp_email, email),
            pending_email = NULL,
            email_verified = true,
            otp_code_hash = NULL,
            otp_expires_at = NULL,
            otp_email = NULL,
            otp_attempts = 0,
            updated_at = now()
      WHERE id = $1 AND tenant_id = $2`,
    [userId, tenantId]
  );

  return exports.me(tenantId, userId);
};

exports.saveOnboardingOrganization = async (tenantId, userId, role, d) => {
  if (!['owner', 'admin'].includes(role)) {
    throw new ApiError(403, 'Only owner or admin can configure organization settings', 'FORBIDDEN');
  }

  await query(
    `UPDATE tenants
        SET name = $2,
            legal_name = $3,
            industry = $4,
            business_size = $5,
            country = $6,
            state = $7,
            city = $8,
            address_line1 = $9,
            address_line2 = $10,
            postal_code = $11,
            tax_id = $12,
            website = $13,
            currency = $14,
            language = $15,
            timezone = $16,
            inventory_start_date = $17,
            fiscal_year = $18,
            valuation_method = $19,
            updated_at = now()
      WHERE id = $1`,
    [
      tenantId,
      d.organizationName,
      d.legalName || null,
      d.industry,
      d.businessSize || null,
      d.country,
      d.state || null,
      d.city || null,
      d.addressLine1 || null,
      d.addressLine2 || null,
      d.postalCode || null,
      d.taxId || null,
      d.website || null,
      d.currency,
      d.language,
      d.timezone,
      d.inventoryStartDate || null,
      d.fiscalYear,
      d.valuationMethod || 'FIFO',
    ]
  );

  return exports.me(tenantId, userId);
};

exports.saveOnboardingInventory = async (tenantId, userId, role, d) => {
  if (!['owner', 'admin'].includes(role)) {
    throw new ApiError(403, 'Only owner or admin can configure inventory preferences', 'FORBIDDEN');
  }

  await query(
    `UPDATE tenants
        SET inventory_type = $2,
            inventory_capabilities = $3::jsonb,
            sku_scale = $4,
            sales_channels = $5::jsonb,
            onboarding_completed = true,
            updated_at = now()
      WHERE id = $1`,
    [
      tenantId,
      d.skip ? null : d.inventoryType || 'Track & manage Inventory',
      JSON.stringify(d.inventoryCapabilities || []),
      d.skuScale || null,
      JSON.stringify(d.salesChannels || []),
    ]
  );

  return exports.me(tenantId, userId);
};
