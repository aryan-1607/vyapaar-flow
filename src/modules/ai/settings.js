// Tenant AI settings (consent switch, digest opt-in, pseudonymization) + Response Cache (ai_cache).
const crypto = require('crypto');
const { query } = require('../../config/db');

const DEFAULT_SETTINGS = {
  aiEnabled: true,
  digestEnabled: false,
  pseudonymize: true,
  monthlyQuota: null,
};

function mapSettingsRow(row) {
  if (!row) return { ...DEFAULT_SETTINGS };
  return {
    aiEnabled: Boolean(row.ai_enabled),
    digestEnabled: Boolean(row.digest_enabled),
    pseudonymize: Boolean(row.pseudonymize),
    monthlyQuota: row.monthly_quota === null || row.monthly_quota === undefined ? null : Number(row.monthly_quota),
    updatedAt: row.updated_at || null,
  };
}

async function getTenantAiSettings(tenantId) {
  const { rows } = await query(
    `SELECT * FROM tenant_ai_settings WHERE tenant_id = $1`,
    [tenantId]
  );
  return mapSettingsRow(rows[0]);
}

async function updateTenantAiSettings(tenantId, patch = {}) {
  const current = await getTenantAiSettings(tenantId);
  const next = {
    aiEnabled: patch.aiEnabled !== undefined ? Boolean(patch.aiEnabled) : current.aiEnabled,
    digestEnabled: patch.digestEnabled !== undefined ? Boolean(patch.digestEnabled) : current.digestEnabled,
    pseudonymize: patch.pseudonymize !== undefined ? Boolean(patch.pseudonymize) : current.pseudonymize,
    monthlyQuota: patch.monthlyQuota !== undefined ? patch.monthlyQuota : current.monthlyQuota,
  };
  const { rows } = await query(
    `INSERT INTO tenant_ai_settings (tenant_id, ai_enabled, digest_enabled, pseudonymize, monthly_quota, updated_at)
     VALUES ($1, $2, $3, $4, $5, now())
     ON CONFLICT (tenant_id) DO UPDATE SET
       ai_enabled = EXCLUDED.ai_enabled,
       digest_enabled = EXCLUDED.digest_enabled,
       pseudonymize = EXCLUDED.pseudonymize,
       monthly_quota = EXCLUDED.monthly_quota,
       updated_at = now()
     RETURNING *`,
    [tenantId, next.aiEnabled, next.digestEnabled, next.pseudonymize, next.monthlyQuota]
  );
  return mapSettingsRow(rows[0]);
}

function buildCacheKey(normalizedQuestion, role = 'manager') {
  const raw = `${String(role).toLowerCase()}|${String(normalizedQuestion || '').trim().toLowerCase().replace(/\s+/g, ' ')}`;
  return crypto.createHash('sha256').update(raw).digest('hex');
}

async function getCachedResponse(tenantId, cacheKey, dataVersion = 'v1') {
  const { rows } = await query(
    `SELECT response FROM ai_cache
      WHERE tenant_id = $1 AND cache_key = $2 AND data_version = $3 AND expires_at > now()`,
    [tenantId, cacheKey, dataVersion]
  );
  return rows[0]?.response || null;
}

async function setCachedResponse(tenantId, cacheKey, response, { dataVersion = 'v1', ttlSeconds = 300 } = {}) {
  const ttl = Math.max(10, Math.min(3600, Math.trunc(Number(ttlSeconds) || 300)));
  await query(
    `INSERT INTO ai_cache (tenant_id, cache_key, data_version, response, expires_at)
     VALUES ($1, $2, $3, $4::jsonb, now() + ($5 || ' seconds')::interval)
     ON CONFLICT (tenant_id, cache_key, data_version) DO UPDATE SET
       response = EXCLUDED.response,
       expires_at = EXCLUDED.expires_at,
       created_at = now()`,
    [tenantId, cacheKey, dataVersion, JSON.stringify(response), String(ttl)]
  );
}

module.exports = {
  DEFAULT_SETTINGS,
  getTenantAiSettings,
  updateTenantAiSettings,
  buildCacheKey,
  getCachedResponse,
  setCachedResponse,
};
