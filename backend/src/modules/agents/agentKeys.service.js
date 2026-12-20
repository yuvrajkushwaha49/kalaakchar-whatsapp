import axios from 'axios';
import { executeQuery, isUsingFallback, getMemoryStore, saveMemoryStore } from '../../database/db.js';
import { encryptToken, decryptToken } from '../../utils/crypto.js';

let tablesEnsured = false;

export async function ensureAgentKeysTables() {
  if (tablesEnsured || isUsingFallback()) return;
  await executeQuery(`
    CREATE TABLE IF NOT EXISTS ai_agent_provider_keys (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      profile_name VARCHAR(120) NOT NULL,
      provider ENUM('google_gemini', 'openai', 'anthropic') NOT NULL DEFAULT 'google_gemini',
      model_name VARCHAR(120) NOT NULL,
      api_key_encrypted TEXT NOT NULL,
      key_masked VARCHAR(40) NOT NULL,
      is_enabled TINYINT(1) NOT NULL DEFAULT 1,
      is_default TINYINT(1) NOT NULL DEFAULT 0,
      priority_order INT NOT NULL DEFAULT 1,
      created_by BIGINT UNSIGNED NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // Ensure priority_order column exists on existing installations
  try {
    const cols = await executeQuery("SHOW COLUMNS FROM ai_agent_provider_keys LIKE 'priority_order'");
    if (!cols || cols.length === 0) {
      await executeQuery('ALTER TABLE ai_agent_provider_keys ADD COLUMN priority_order INT NOT NULL DEFAULT 1 AFTER is_default');
    }
  } catch (_) {}

  await executeQuery(`
    CREATE TABLE IF NOT EXISTS ai_agent_global_settings (
      setting_key VARCHAR(80) PRIMARY KEY,
      setting_value VARCHAR(500) NOT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  tablesEnsured = true;
}

function maskKey(raw = '') {
  const s = String(raw || '').trim();
  if (s.length <= 8) return '****';
  return `${s.slice(0, 4)}...${s.slice(-4)}`;
}

export async function testProviderKey({ provider = 'google_gemini', modelName, apiKey }) {
  const key = String(apiKey || '').trim();
  const model = String(modelName || '').trim();
  if (!key) {
    const err = new Error('API key is required');
    err.statusCode = 400;
    throw err;
  }

  try {
    if (provider === 'google_gemini') {
      const targetModel = (model || 'gemini-2.0-flash').replace(/^models\//i, '');
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(key)}`;
      const resp = await axios.post(
        url,
        { contents: [{ parts: [{ text: 'Reply with OK' }] }] },
        { timeout: 12000 }
      );
      const reply = resp.data?.candidates?.[0]?.content?.parts?.[0]?.text || 'OK';
      return { valid: true, provider, modelName: targetModel, message: `Verified live (${reply.trim().slice(0, 30)})` };
    }

    if (provider === 'openai') {
      const targetModel = model || 'gpt-4o-mini';
      const resp = await axios.post(
        'https://api.openai.com/v1/chat/completions',
        { model: targetModel, messages: [{ role: 'user', content: 'Say OK' }], max_tokens: 5 },
        { headers: { Authorization: `Bearer ${key}` }, timeout: 12000 }
      );
      const reply = resp.data?.choices?.[0]?.message?.content || 'OK';
      return { valid: true, provider, modelName: targetModel, message: `Verified live (${reply.trim().slice(0, 30)})` };
    }

    if (provider === 'anthropic') {
      const targetModel = model || 'claude-3-5-sonnet-latest';
      const resp = await axios.post(
        'https://api.anthropic.com/v1/messages',
        { model: targetModel, max_tokens: 10, messages: [{ role: 'user', content: 'Say OK' }] },
        {
          headers: {
            'x-api-key': key,
            'anthropic-version': '2023-06-01',
            'content-type': 'application/json'
          },
          timeout: 12000
        }
      );
      const reply = resp.data?.content?.[0]?.text || 'OK';
      return { valid: true, provider, modelName: targetModel, message: `Verified live (${reply.trim().slice(0, 30)})` };
    }

    throw new Error(`Unsupported provider: ${provider}`);
  } catch (err) {
    const apiMsg = err.response?.data?.error?.message || err.message || 'Key verification failed';
    console.warn(`[AgentKeys] ${provider} (${model}) verification failed:`, apiMsg);
    const outErr = new Error(apiMsg);
    outErr.statusCode = 400;
    throw outErr;
  }
}

export async function listProviderKeys() {
  await ensureAgentKeysTables();
  if (isUsingFallback()) {
    const store = getMemoryStore();
    return (store.ai_agent_provider_keys || []).map(({ api_key_encrypted, ...rest }) => rest);
  }
  return executeQuery(
    `SELECT id, profile_name, provider, model_name, key_masked, is_enabled, is_default, priority_order, created_at, updated_at
     FROM ai_agent_provider_keys
     ORDER BY priority_order ASC, is_default DESC, id ASC`
  );
}

export async function addProviderKey(userId, { profileName, provider = 'google_gemini', modelName, apiKey, isEnabled = true, isDefault = false, priorityOrder = null }) {
  await ensureAgentKeysTables();
  // Verify live before saving
  await testProviderKey({ provider, modelName, apiKey });

  const encrypted = encryptToken(String(apiKey).trim());
  const masked = maskKey(apiKey);

  if (isUsingFallback()) {
    const store = getMemoryStore();
    if (!store.ai_agent_provider_keys) store.ai_agent_provider_keys = [];
    if (isDefault) store.ai_agent_provider_keys.forEach(k => { k.is_default = 0; });
    const nextOrder = priorityOrder ? Number(priorityOrder) : (store.ai_agent_provider_keys.length + 1);
    const rec = {
      id: (store.ai_agent_provider_keys.reduce((m, x) => Math.max(m, x.id), 0) || 0) + 1,
      profile_name: profileName,
      provider,
      model_name: modelName,
      api_key_encrypted: encrypted,
      key_masked: masked,
      is_enabled: isEnabled ? 1 : 0,
      is_default: isDefault ? 1 : 0,
      priority_order: nextOrder,
      created_by: userId,
      created_at: new Date().toISOString()
    };
    store.ai_agent_provider_keys.push(rec);
    saveMemoryStore();
    const { api_key_encrypted, ...safe } = rec;
    return safe;
  }

  if (isDefault) {
    await executeQuery('UPDATE ai_agent_provider_keys SET is_default = 0');
  }

  let seqOrder = priorityOrder ? Number(priorityOrder) : null;
  if (!seqOrder || seqOrder < 1) {
    const maxRows = await executeQuery('SELECT COALESCE(MAX(priority_order), 0) AS maxOrder FROM ai_agent_provider_keys');
    seqOrder = Number(maxRows?.[0]?.maxOrder || 0) + 1;
  }

  const res = await executeQuery(
    `INSERT INTO ai_agent_provider_keys (profile_name, provider, model_name, api_key_encrypted, key_masked, is_enabled, is_default, priority_order, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [profileName, provider, modelName, encrypted, masked, isEnabled ? 1 : 0, isDefault ? 1 : 0, seqOrder, userId || null]
  );

  const rows = await executeQuery(
    `SELECT id, profile_name, provider, model_name, key_masked, is_enabled, is_default, priority_order, created_at FROM ai_agent_provider_keys WHERE id = ? LIMIT 1`,
    [res.insertId]
  );
  return rows[0];
}

export async function reorderProviderKeys(orderedIds = []) {
  await ensureAgentKeysTables();
  const ids = (Array.isArray(orderedIds) ? orderedIds : []).map(Number).filter(n => Number.isFinite(n) && n > 0);
  if (isUsingFallback()) {
    const store = getMemoryStore();
    ids.forEach((id, idx) => {
      const k = (store.ai_agent_provider_keys || []).find(x => Number(x.id) === id);
      if (k) k.priority_order = idx + 1;
    });
    saveMemoryStore();
    return listProviderKeys();
  }
  for (let i = 0; i < ids.length; i++) {
    await executeQuery('UPDATE ai_agent_provider_keys SET priority_order = ? WHERE id = ?', [i + 1, ids[i]]);
  }
  return listProviderKeys();
}

export async function updateProviderKeyStatus(id, { isEnabled, isDefault }) {
  await ensureAgentKeysTables();
  if (isDefault) {
    await executeQuery('UPDATE ai_agent_provider_keys SET is_default = 0');
    await executeQuery('UPDATE ai_agent_provider_keys SET is_default = 1, is_enabled = 1 WHERE id = ?', [Number(id)]);
  }
  if (isEnabled !== undefined) {
    await executeQuery('UPDATE ai_agent_provider_keys SET is_enabled = ? WHERE id = ?', [isEnabled ? 1 : 0, Number(id)]);
  }
  const rows = await executeQuery(
    `SELECT id, profile_name, provider, model_name, key_masked, is_enabled, is_default, created_at FROM ai_agent_provider_keys WHERE id = ? LIMIT 1`,
    [Number(id)]
  );
  return rows[0] || null;
}

export async function deleteProviderKey(id) {
  await ensureAgentKeysTables();
  const res = await executeQuery('DELETE FROM ai_agent_provider_keys WHERE id = ?', [Number(id)]);
  return res.affectedRows > 0;
}

export async function testExistingProviderKey(id) {
  await ensureAgentKeysTables();
  const rows = await executeQuery('SELECT * FROM ai_agent_provider_keys WHERE id = ? LIMIT 1', [Number(id)]);
  if (!rows[0]) {
    const err = new Error('Model key not found');
    err.statusCode = 404;
    throw err;
  }
  const decrypted = decryptToken(rows[0].api_key_encrypted);
  return testProviderKey({
    provider: rows[0].provider,
    modelName: rows[0].model_name,
    apiKey: decrypted
  });
}

export async function getActiveDecryptedAgentKeys() {
  try {
    await ensureAgentKeysTables();
    if (isUsingFallback()) return [];
    const rows = await executeQuery(
      `SELECT id, profile_name, provider, model_name, api_key_encrypted, is_default, priority_order
       FROM ai_agent_provider_keys
       WHERE is_enabled = 1
       ORDER BY priority_order ASC, is_default DESC, id ASC`
    );
    return rows.map(r => ({
      ...r,
      apiKey: decryptToken(r.api_key_encrypted)
    })).filter(r => r.apiKey);
  } catch {
    return [];
  }
}

export async function getGlobalAgentSettings() {
  await ensureAgentKeysTables();
  const defaults = {
    agent_global_enabled: 'true',
    agent_temperature: '0.3',
    agent_max_output_tokens: '1000',
    agent_rate_limit_per_min: '30'
  };
  if (isUsingFallback()) return defaults;
  const rows = await executeQuery('SELECT setting_key, setting_value FROM ai_agent_global_settings');
  const out = { ...defaults };
  for (const r of rows) {
    out[r.setting_key] = r.setting_value;
  }
  return out;
}

export async function saveGlobalAgentSettings(payload = {}) {
  await ensureAgentKeysTables();
  const allowed = ['agent_global_enabled', 'agent_temperature', 'agent_max_output_tokens', 'agent_rate_limit_per_min'];
  for (const k of allowed) {
    if (payload[k] !== undefined) {
      await executeQuery(
        `INSERT INTO ai_agent_global_settings (setting_key, setting_value)
         VALUES (?, ?)
         ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
        [k, String(payload[k])]
      );
    }
  }
  return getGlobalAgentSettings();
}

export async function getAdminAgentsOverview() {
  await ensureAgentKeysTables();
  const [agentsCountRows, traceStatsRows, recentAgents] = await Promise.all([
    executeQuery('SELECT COUNT(*) AS total, SUM(CASE WHEN status = "published" THEN 1 ELSE 0 END) AS published FROM ai_agents'),
    executeQuery(`
      SELECT
        COUNT(*) AS totalRequests,
        SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END) AS successRequests,
        SUM(CASE WHEN status = 'blocked' THEN 1 ELSE 0 END) AS guardedRequests,
        ROUND(AVG(latency_ms)) AS avgLatencyMs,
        SUM(COALESCE(token_usage, 0)) AS totalTokens
      FROM ai_execution_traces
    `).catch(() => [{ totalRequests: 0, successRequests: 0, guardedRequests: 0, avgLatencyMs: 0, totalTokens: 0 }]),
    executeQuery(`
      SELECT a.id, a.tenant_id, a.name, a.slug, a.status, a.active_prompt_version, a.knowledge_version, a.created_at,
             b.name AS business_name
      FROM ai_agents a
      LEFT JOIN businesses b ON b.id = a.tenant_id
      ORDER BY a.updated_at DESC
      LIMIT 30
    `).catch(() => [])
  ]);

  const counts = agentsCountRows[0] || { total: 0, published: 0 };
  const traces = traceStatsRows[0] || { totalRequests: 0, successRequests: 0, guardedRequests: 0, avgLatencyMs: 0, totalTokens: 0 };

  return {
    totalAgents: Number(counts.total || 0),
    publishedAgents: Number(counts.published || 0),
    totalRequests: Number(traces.totalRequests || 0),
    successRequests: Number(traces.successRequests || 0),
    guardedRequests: Number(traces.guardedRequests || 0),
    avgLatencyMs: Number(traces.avgLatencyMs || 0),
    totalTokens: Number(traces.totalTokens || 0),
    agents: recentAgents
  };
}
