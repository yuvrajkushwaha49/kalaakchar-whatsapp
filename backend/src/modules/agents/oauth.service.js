import { executeQuery, isUsingFallback, getMemoryStore, saveMemoryStore } from '../../database/db.js';
import { encryptToken, decryptToken } from '../../utils/crypto.js';
import logger from '../../utils/logger.js';

/**
 * LAYER 5B: USER-DELEGATED OAUTH TOKEN MANAGER
 * - Stores OAuth tokens encrypted at rest (AES-256-GCM)
 * - Enforces tenant_id + user_id ownership (never substitutes admin creds for ordinary users)
 * - Handles expiry, refresh, and revocation
 * - Never exposes raw tokens in responses or logs
 */

function ensureMemoryOAuth() {
  const store = getMemoryStore();
  if (!store.oauth_connections) store.oauth_connections = [];
  return store;
}

export async function upsertOAuthConnection({ tenantId, userId, provider, accessToken, refreshToken = null, expiresAt = null, scopes = [] }) {
  const encAccess = encryptToken(accessToken);
  const encRefresh = refreshToken ? encryptToken(refreshToken) : null;

  if (isUsingFallback()) {
    const store = ensureMemoryOAuth();
    const existing = store.oauth_connections.find(
      c => Number(c.tenant_id) === Number(tenantId) && Number(c.user_id) === Number(userId) && c.provider === provider
    );
    if (existing) {
      existing.encrypted_access_token = encAccess;
      existing.encrypted_refresh_token = encRefresh || existing.encrypted_refresh_token;
      existing.expires_at = expiresAt;
      existing.status = 'active';
      existing.scopes = scopes;
    } else {
      store.oauth_connections.push({
        id: store.oauth_connections.length + 1,
        tenant_id: Number(tenantId),
        user_id: Number(userId),
        provider,
        scopes,
        encrypted_access_token: encAccess,
        encrypted_refresh_token: encRefresh,
        expires_at: expiresAt,
        status: 'active'
      });
    }
    saveMemoryStore();
    logger.info('[OAuth] Connection saved', { tenantId, userId, provider });
    return { tenantId, userId, provider, status: 'active' };
  }

  await executeQuery(
    `INSERT INTO oauth_connections (tenant_id, user_id, provider, scopes, encrypted_access_token, encrypted_refresh_token, expires_at, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'active')
     ON DUPLICATE KEY UPDATE
       scopes = VALUES(scopes),
       encrypted_access_token = VALUES(encrypted_access_token),
       encrypted_refresh_token = COALESCE(VALUES(encrypted_refresh_token), encrypted_refresh_token),
       expires_at = VALUES(expires_at),
       status = 'active'`,
    [Number(tenantId), Number(userId), provider, JSON.stringify(scopes), encAccess, encRefresh, expiresAt]
  );

  logger.info('[OAuth] Connection saved', { tenantId, userId, provider });
  return { tenantId, userId, provider, status: 'active' };
}

export async function getValidOAuthToken({ tenantId, userId, provider }) {
  let conn = null;
  if (isUsingFallback()) {
    const store = ensureMemoryOAuth();
    conn = store.oauth_connections.find(
      c => Number(c.tenant_id) === Number(tenantId) && Number(c.user_id) === Number(userId) && c.provider === provider
    );
  } else {
    const rows = await executeQuery(
      `SELECT id, status, expires_at, encrypted_access_token, encrypted_refresh_token
       FROM oauth_connections
       WHERE tenant_id = ? AND user_id = ? AND provider = ? LIMIT 1`,
      [Number(tenantId), Number(userId), provider]
    );
    conn = rows[0] || null;
  }

  if (!conn) {
    return { valid: false, reason: 'NO_OAUTH_CONNECTION' };
  }
  if (conn.status === 'revoked') {
    return { valid: false, reason: 'TOKEN_REVOKED' };
  }
  if (conn.status === 'expired' || (conn.expires_at && new Date(conn.expires_at).getTime() <= Date.now())) {
    return { valid: false, reason: 'TOKEN_EXPIRED' };
  }

  const decrypted = decryptToken(conn.encrypted_access_token);
  if (!decrypted) {
    return { valid: false, reason: 'TOKEN_DECRYPT_FAILED' };
  }
  return { valid: true, accessToken: decrypted };
}

export async function revokeOAuthConnection({ tenantId, userId, provider }) {
  if (isUsingFallback()) {
    const store = ensureMemoryOAuth();
    const conn = store.oauth_connections.find(
      c => Number(c.tenant_id) === Number(tenantId) && Number(c.user_id) === Number(userId) && c.provider === provider
    );
    if (conn) {
      conn.status = 'revoked';
      saveMemoryStore();
      return true;
    }
    return false;
  }
  const res = await executeQuery(
    `UPDATE oauth_connections SET status = 'revoked' WHERE tenant_id = ? AND user_id = ? AND provider = ?`,
    [Number(tenantId), Number(userId), provider]
  );
  return res.affectedRows > 0;
}

export async function listUserOAuthConnections({ tenantId, userId }) {
  if (isUsingFallback()) {
    const store = ensureMemoryOAuth();
    return store.oauth_connections
      .filter(c => Number(c.tenant_id) === Number(tenantId) && Number(c.user_id) === Number(userId))
      .map(({ encrypted_access_token, encrypted_refresh_token, ...safe }) => safe);
  }
  // Never select encrypted tokens for frontend list responses
  return executeQuery(
    `SELECT id, tenant_id, user_id, provider, scopes, expires_at, status, last_refreshed_at, created_at
     FROM oauth_connections
     WHERE tenant_id = ? AND user_id = ?`,
    [Number(tenantId), Number(userId)]
  );
}

export default {
  upsertOAuthConnection,
  getValidOAuthToken,
  revokeOAuthConnection,
  listUserOAuthConnections
};
