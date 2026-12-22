const router = require('express').Router();
const Joi = require('joi');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const auth = require('../../middlewares/auth');
const tenant = require('../../middlewares/tenant');
const authorize = require('../../middlewares/rbac');
const validate = require('../../middlewares/validate');
const asyncHandler = require('../../utils/asyncHandler');
const ApiError = require('../../utils/ApiError');
const env = require('../../config/env');
const { query, withTransaction } = require('../../config/db');
const { sendTeamInviteEmail, isEmailConfigured } = require('../auth/mailer');
const { signAccessToken, issueRefreshToken } = require('../auth/service');

const sha256 = (v) => crypto.createHash('sha256').update(String(v)).digest('hex');

const createSchema = Joi.object({
  name: Joi.string().trim().min(2).max(100).required(),
  email: Joi.string().trim().lowercase().email().required(),
  password: Joi.string().min(8).max(72).required(),
  role: Joi.string().valid('admin', 'manager', 'staff', 'viewer').required(),
});

const roleSchema = Joi.object({
  role: Joi.string().valid('owner', 'admin', 'manager', 'staff', 'viewer').required(),
});

const statusSchema = Joi.object({
  isActive: Joi.boolean().required(),
});

const inviteSchema = Joi.object({
  email: Joi.string().trim().lowercase().email().required(),
  name: Joi.string().trim().min(2).max(100).allow('', null),
  role: Joi.string().valid('admin', 'manager', 'staff', 'viewer').required(),
});

const acceptInviteSchema = Joi.object({
  token: Joi.string().trim().min(16).max(200).required(),
  name: Joi.string().trim().min(2).max(100).required(),
  password: Joi.string().min(8).max(72).required(),
});

async function countActiveOwners(client, tenantId) {
  const { rows } = await client.query(
    `SELECT count(*)::int AS n FROM users WHERE tenant_id = $1 AND role = 'owner' AND is_active = true`,
    [tenantId]
  );
  return rows[0]?.n || 0;
}

// ==========================================
// Public Invite endpoints (NO auth required)
// ==========================================

router.get('/invites/verify', asyncHandler(async (req, res) => {
  const token = String(req.query.token || '').trim();
  if (!token) throw new ApiError(400, 'Invite token is required', 'VALIDATION_ERROR');
  const { rows } = await query(
    `SELECT i.id, i.email, i.name, i.role, i.expires_at, i.accepted_at, i.revoked_at,
            t.name AS tenant_name
       FROM team_invites i
       JOIN tenants t ON t.id = i.tenant_id
      WHERE i.token_hash = $1`,
    [sha256(token)]
  );
  const inv = rows[0];
  if (!inv || inv.accepted_at || inv.revoked_at || new Date(inv.expires_at).getTime() < Date.now()) {
    throw new ApiError(400, 'This invitation link is invalid, already used, or has expired.', 'INVALID_INVITE');
  }
  res.json({
    success: true,
    data: {
      email: inv.email,
      name: inv.name || '',
      role: inv.role,
      tenantName: inv.tenant_name,
      expiresAt: inv.expires_at,
    },
  });
}));

router.post('/invites/accept', validate(acceptInviteSchema), asyncHandler(async (req, res) => {
  const { token, name, password } = req.body;
  const hash = sha256(token);
  const passwordHash = await bcrypt.hash(password, env.bcryptRounds);

  const user = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT * FROM team_invites WHERE token_hash = $1 FOR UPDATE`,
      [hash]
    );
    const inv = rows[0];
    if (!inv || inv.accepted_at || inv.revoked_at || new Date(inv.expires_at).getTime() < Date.now()) {
      throw new ApiError(400, 'This invitation link is invalid, already used, or has expired.', 'INVALID_INVITE');
    }

    const dup = await client.query('SELECT 1 FROM users WHERE lower(email) = $1', [inv.email.toLowerCase()]);
    if (dup.rowCount) {
      throw new ApiError(409, 'An account with this email already exists.', 'EMAIL_TAKEN');
    }

    const u = await client.query(
      `INSERT INTO users (tenant_id, name, email, password_hash, role, email_verified, token_version, last_login_at)
       VALUES ($1, $2, $3, $4, $5, true, 1, now())
       RETURNING id, tenant_id, name, email, role, token_version`,
      [inv.tenant_id, name, inv.email.toLowerCase(), passwordHash, inv.role]
    );
    await client.query('UPDATE team_invites SET accepted_at = now() WHERE id = $1', [inv.id]);
    return u.rows[0];
  });

  const refresh = await issueRefreshToken(user.id, user.tenant_id, req.headers['user-agent']);
  const { serializeCookie, appendSetCookie } = require('../../utils/cookies');
  const isSecure =
    env.nodeEnv === 'production' &&
    (env.apiUrl.startsWith('https://') || env.frontendUrl.startsWith('https://'));
  appendSetCookie(
    res,
    serializeCookie('vf_refresh', refresh.refreshToken, {
      httpOnly: true,
      secure: isSecure,
      sameSite: 'Lax',
      path: '/api/v1/auth',
      maxAge: env.refreshTokenDays * 24 * 60 * 60,
    })
  );

  res.status(201).json({
    success: true,
    data: {
      token: signAccessToken(user),
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        tenantId: user.tenant_id,
      },
    },
  });
}));

// ==========================================
// Authenticated Team Management (Owner/Admin)
// ==========================================

router.use(auth, tenant);

router.get('/', authorize('owner', 'admin'), asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT id, name, email, role, is_active, email_verified, must_change_password, last_login_at, created_at
       FROM users
      WHERE tenant_id = $1
      ORDER BY created_at`,
    [req.tenantId]
  );
  res.json({ success: true, data: rows });
}));

// Direct create: owner-added team members are verified by default (F3) and prompted to change password on first login
router.post('/', authorize('owner', 'admin'), validate(createSchema), asyncHandler(async (req, res) => {
  const { name, email, password, role } = req.body;
  if (role === 'admin' && req.user.role !== 'owner') {
    throw new ApiError(403, 'Only owner can create admins', 'FORBIDDEN');
  }
  const hash = await bcrypt.hash(password, env.bcryptRounds);
  const { rows } = await query(
    `INSERT INTO users (tenant_id, name, email, password_hash, role, email_verified, must_change_password, token_version)
     VALUES ($1,$2,$3,$4,$5,true,true,1)
     RETURNING id, name, email, role, is_active, email_verified, must_change_password, created_at`,
    [req.tenantId, name, email, hash, role]
  );
  res.status(201).json({ success: true, data: rows[0] });
}));

// N5: Pending invites list
router.get('/invites', authorize('owner', 'admin'), asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT i.id, i.email, i.name, i.role, i.expires_at, i.created_at,
            u.name AS invited_by_name
       FROM team_invites i
       LEFT JOIN users u ON u.id = i.invited_by
      WHERE i.tenant_id = $1 AND i.accepted_at IS NULL AND i.revoked_at IS NULL
      ORDER BY i.created_at DESC`,
    [req.tenantId]
  );
  res.json({ success: true, data: rows });
}));

// N5: Create email invite (user sets own password)
router.post('/invites', authorize('owner', 'admin'), validate(inviteSchema), asyncHandler(async (req, res) => {
  const { email, name, role } = req.body;
  if (role === 'admin' && req.user.role !== 'owner') {
    throw new ApiError(403, 'Only owner can invite admins', 'FORBIDDEN');
  }

  const existingUser = await query('SELECT 1 FROM users WHERE lower(email) = $1', [email]);
  if (existingUser.rowCount) {
    throw new ApiError(409, 'A user with this email already exists', 'EMAIL_TAKEN');
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = sha256(rawToken);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  const [inviterRes, tenantRes] = await Promise.all([
    query('SELECT name FROM users WHERE id = $1', [req.user.id]),
    query('SELECT name FROM tenants WHERE id = $1', [req.tenantId]),
  ]);

  const invite = await withTransaction(async (client) => {
    await client.query(
      `UPDATE team_invites SET revoked_at = now()
        WHERE tenant_id = $1 AND lower(email) = $2 AND accepted_at IS NULL AND revoked_at IS NULL`,
      [req.tenantId, email]
    );
    const { rows } = await client.query(
      `INSERT INTO team_invites (tenant_id, email, name, role, token_hash, invited_by, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, email, name, role, expires_at, created_at`,
      [req.tenantId, email, name || null, role, tokenHash, req.user.id, expiresAt]
    );
    return rows[0];
  });

  const inviteUrl = `${env.frontendUrl}/accept-invite?token=${encodeURIComponent(rawToken)}`;
  let emailSent = false;
  if (isEmailConfigured()) {
    try {
      await sendTeamInviteEmail(email, {
        inviteUrl,
        orgName: tenantRes.rows[0]?.name,
        role,
        inviterName: inviterRes.rows[0]?.name,
      });
      emailSent = true;
    } catch {
      emailSent = false;
    }
  }

  res.status(201).json({
    success: true,
    data: {
      ...invite,
      emailSent,
      // Provide shareable link when SMTP isn't configured or delivery fails so owner can still invite
      inviteUrl: emailSent && env.nodeEnv === 'production' ? undefined : inviteUrl,
    },
  });
}));

// N5: Resend invite (rotates token & expiry)
router.post('/invites/:inviteId/resend', authorize('owner', 'admin'), asyncHandler(async (req, res) => {
  const { inviteId } = req.params;
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = sha256(rawToken);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  const { rows } = await query(
    `UPDATE team_invites
        SET token_hash = $3, expires_at = $4
      WHERE id = $1 AND tenant_id = $2 AND accepted_at IS NULL AND revoked_at IS NULL
      RETURNING id, email, name, role, expires_at`,
    [inviteId, req.tenantId, tokenHash, expiresAt]
  );
  const invite = rows[0];
  if (!invite) throw new ApiError(404, 'Pending invite not found', 'NOT_FOUND');

  const [inviterRes, tenantRes] = await Promise.all([
    query('SELECT name FROM users WHERE id = $1', [req.user.id]),
    query('SELECT name FROM tenants WHERE id = $1', [req.tenantId]),
  ]);

  const inviteUrl = `${env.frontendUrl}/accept-invite?token=${encodeURIComponent(rawToken)}`;
  let emailSent = false;
  if (isEmailConfigured()) {
    try {
      await sendTeamInviteEmail(invite.email, {
        inviteUrl,
        orgName: tenantRes.rows[0]?.name,
        role: invite.role,
        inviterName: inviterRes.rows[0]?.name,
      });
      emailSent = true;
    } catch {
      emailSent = false;
    }
  }

  res.json({
    success: true,
    data: {
      ...invite,
      emailSent,
      inviteUrl: emailSent && env.nodeEnv === 'production' ? undefined : inviteUrl,
    },
  });
}));

router.delete('/invites/:inviteId', authorize('owner', 'admin'), asyncHandler(async (req, res) => {
  const { rows } = await query(
    `UPDATE team_invites SET revoked_at = now()
      WHERE id = $1 AND tenant_id = $2 AND accepted_at IS NULL AND revoked_at IS NULL
      RETURNING id`,
    [req.params.inviteId, req.tenantId]
  );
  if (!rows[0]) throw new ApiError(404, 'Pending invite not found', 'NOT_FOUND');
  res.json({ success: true, data: { id: rows[0].id, revoked: true } });
}));

// N5: Update user role (+ owner protection + F8 token_version bump)
router.patch('/:id/role', authorize('owner', 'admin'), validate(roleSchema), asyncHandler(async (req, res) => {
  const targetId = req.params.id;
  const newRole = req.body.role;

  const updated = await withTransaction(async (client) => {
    const { rows } = await client.query(
      'SELECT id, role, is_active FROM users WHERE id = $1 AND tenant_id = $2 FOR UPDATE',
      [targetId, req.tenantId]
    );
    const target = rows[0];
    if (!target) throw new ApiError(404, 'User not found', 'NOT_FOUND');

    // Only owner can promote to or modify owner/admin
    if ((target.role === 'owner' || target.role === 'admin' || newRole === 'owner' || newRole === 'admin') && req.user.role !== 'owner') {
      throw new ApiError(403, 'Only owner can change admin or owner roles', 'FORBIDDEN');
    }

    // Cannot demote the last active owner
    if (target.role === 'owner' && newRole !== 'owner') {
      const owners = await countActiveOwners(client, req.tenantId);
      if (owners <= 1) {
        throw new ApiError(409, 'Cannot demote the last active owner of the organization.', 'CONFLICT');
      }
    }

    const r = await client.query(
      `UPDATE users
          SET role = $3,
              token_version = token_version + 1,
              updated_at = now()
        WHERE id = $1 AND tenant_id = $2
        RETURNING id, name, email, role, is_active, last_login_at, created_at`,
      [targetId, req.tenantId, newRole]
    );
    await client.query('UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND tenant_id = $2 AND revoked_at IS NULL', [
      targetId,
      req.tenantId,
    ]);
    return r.rows[0];
  });

  res.json({ success: true, data: updated });
}));

// N5: Activate / Deactivate user (+ self/last-owner protection + F8 instant revocation)
router.patch('/:id/status', authorize('owner', 'admin'), validate(statusSchema), asyncHandler(async (req, res) => {
  const targetId = req.params.id;
  const { isActive } = req.body;

  if (targetId === req.user.id && !isActive) {
    throw new ApiError(400, 'You cannot deactivate your own account.', 'VALIDATION_ERROR');
  }

  const updated = await withTransaction(async (client) => {
    const { rows } = await client.query(
      'SELECT id, role, is_active FROM users WHERE id = $1 AND tenant_id = $2 FOR UPDATE',
      [targetId, req.tenantId]
    );
    const target = rows[0];
    if (!target) throw new ApiError(404, 'User not found', 'NOT_FOUND');

    if ((target.role === 'owner' || target.role === 'admin') && req.user.role !== 'owner') {
      throw new ApiError(403, 'Only owner can change admin or owner status', 'FORBIDDEN');
    }

    if (target.role === 'owner' && !isActive) {
      const owners = await countActiveOwners(client, req.tenantId);
      if (owners <= 1) {
        throw new ApiError(409, 'Cannot deactivate the last active owner.', 'CONFLICT');
      }
    }

    const r = await client.query(
      `UPDATE users
          SET is_active = $3,
              token_version = token_version + 1,
              updated_at = now()
        WHERE id = $1 AND tenant_id = $2
        RETURNING id, name, email, role, is_active, last_login_at, created_at`,
      [targetId, req.tenantId, isActive]
    );
    if (!isActive) {
      await client.query(
        'UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND tenant_id = $2 AND revoked_at IS NULL',
        [targetId, req.tenantId]
      );
    }
    return r.rows[0];
  });

  res.json({ success: true, data: updated });
}));

// N5: Remove user (with owner/self protections; gracefully handles FK references)
router.delete('/:id', authorize('owner', 'admin'), asyncHandler(async (req, res) => {
  const targetId = req.params.id;
  if (targetId === req.user.id) {
    throw new ApiError(400, 'You cannot remove your own account.', 'VALIDATION_ERROR');
  }

  const result = await withTransaction(async (client) => {
    const { rows } = await client.query(
      'SELECT id, role FROM users WHERE id = $1 AND tenant_id = $2 FOR UPDATE',
      [targetId, req.tenantId]
    );
    const target = rows[0];
    if (!target) throw new ApiError(404, 'User not found', 'NOT_FOUND');

    if ((target.role === 'owner' || target.role === 'admin') && req.user.role !== 'owner') {
      throw new ApiError(403, 'Only owner can remove admin or owner accounts', 'FORBIDDEN');
    }

    if (target.role === 'owner') {
      const owners = await countActiveOwners(client, req.tenantId);
      if (owners <= 1) {
        throw new ApiError(409, 'Cannot remove the last active owner.', 'CONFLICT');
      }
    }

    try {
      await client.query('DELETE FROM users WHERE id = $1 AND tenant_id = $2', [targetId, req.tenantId]);
      return { id: targetId, deleted: true };
    } catch (err) {
      if (err.code === '23503') {
        throw new ApiError(
          409,
          'This user has order/stock history and cannot be permanently deleted. Deactivate them instead.',
          'CONFLICT'
        );
      }
      throw err;
    }
  });

  res.json({ success: true, data: result });
}));

module.exports = router;
