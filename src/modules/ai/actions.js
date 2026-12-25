// M5: Safe Actions (propose-and-confirm only).
// The LLM never writes directly to the database. Proposals expire after 30 minutes,
// can be confirmed once (idempotency-protected), and are role-checked and tenant-scoped.
const { query } = require('../../config/db');

class AppError extends Error {
  constructor(message, status = 400, code = 'ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const ALLOWED_ACTIONS = {
  draft_po: { roles: ['owner', 'admin', 'manager'] },
  stock_adjustment: { roles: ['owner', 'admin', 'manager'] },
  create_customer: { roles: ['owner', 'admin', 'manager', 'staff'] },
  record_payment: { roles: ['owner', 'admin', 'manager', 'staff'] },
  update_reorder_level: { roles: ['owner', 'admin', 'manager'] },
};

const PROPOSAL_TTL_MINUTES = 30;

function assertActionAllowed(actionType, role) {
  const def = ALLOWED_ACTIONS[actionType];
  if (!def) {
    throw new AppError(`Action type "${actionType}" is not allowed`, 400, 'AI_ACTION_NOT_ALLOWED');
  }
  if (!def.roles.includes(role)) {
    throw new AppError(`Role "${role}" is not permitted to perform "${actionType}"`, 403, 'FORBIDDEN');
  }
}

async function proposeAction(tenantId, user, { conversationId = null, actionType, params = {}, preview = {}, idempotencyKey = null }) {
  assertActionAllowed(actionType, user.role);
  const { rows } = await query(
    `INSERT INTO ai_actions
       (tenant_id, user_id, conversation_id, action_type, params, preview, status, idempotency_key, expires_at)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, 'proposed', $7, now() + ($8 || ' minutes')::interval)
     RETURNING *`,
    [tenantId, user.id, conversationId || null, actionType, JSON.stringify(params), JSON.stringify(preview), idempotencyKey || null, String(PROPOSAL_TTL_MINUTES)]
  );
  return rows[0];
}

async function listPendingActions(tenantId) {
  // Automatically mark overdue proposals as expired for this tenant.
  await query(
    `UPDATE ai_actions
        SET status = 'expired', resolved_at = now()
      WHERE tenant_id = $1 AND status = 'proposed' AND expires_at <= now()`,
    [tenantId]
  );
  const { rows } = await query(
    `SELECT * FROM ai_actions
      WHERE tenant_id = $1 AND status = 'proposed'
      ORDER BY created_at DESC`,
    [tenantId]
  );
  return rows;
}

async function getAction(tenantId, actionId) {
  const { rows } = await query(
    `SELECT * FROM ai_actions WHERE id = $1 AND tenant_id = $2`,
    [actionId, tenantId]
  );
  if (!rows[0]) throw new AppError('Action proposal not found', 404, 'NOT_FOUND');
  return rows[0];
}

async function confirmAction(tenantId, user, actionId, { resultRef = null } = {}) {
  const action = await getAction(tenantId, actionId);
  assertActionAllowed(action.action_type, user.role);

  if (action.status === 'confirmed') {
    throw new AppError('Action proposal has already been confirmed', 409, 'AI_ACTION_ALREADY_CONFIRMED');
  }
  if (action.status !== 'proposed') {
    throw new AppError(`Action proposal cannot be confirmed (status: ${action.status})`, 409, 'AI_ACTION_INVALID_STATE');
  }
  if (new Date(action.expires_at).getTime() <= Date.now()) {
    await query(
      `UPDATE ai_actions SET status = 'expired', resolved_at = now() WHERE id = $1 AND tenant_id = $2`,
      [actionId, tenantId]
    );
    throw new AppError('Action proposal has expired', 410, 'AI_ACTION_EXPIRED');
  }

  const { rows } = await query(
    `UPDATE ai_actions
        SET status = 'confirmed', result_ref = $3::jsonb, resolved_at = now()
      WHERE id = $1 AND tenant_id = $2 AND status = 'proposed'
      RETURNING *`,
    [actionId, tenantId, resultRef ? JSON.stringify(resultRef) : null]
  );
  if (!rows[0]) throw new AppError('Action proposal has already been resolved', 409, 'AI_ACTION_INVALID_STATE');
  return rows[0];
}

async function rejectAction(tenantId, user, actionId, { reason = null } = {}) {
  const action = await getAction(tenantId, actionId);
  assertActionAllowed(action.action_type, user.role);
  if (action.status !== 'proposed') {
    throw new AppError(`Action proposal cannot be rejected (status: ${action.status})`, 409, 'AI_ACTION_INVALID_STATE');
  }
  const { rows } = await query(
    `UPDATE ai_actions
        SET status = 'rejected', error_message = $3, resolved_at = now()
      WHERE id = $1 AND tenant_id = $2 AND status = 'proposed'
      RETURNING *`,
    [actionId, tenantId, reason || null]
  );
  return rows[0];
}

module.exports = {
  ALLOWED_ACTIONS,
  PROPOSAL_TTL_MINUTES,
  assertActionAllowed,
  proposeAction,
  listPendingActions,
  getAction,
  confirmAction,
  rejectAction,
};
