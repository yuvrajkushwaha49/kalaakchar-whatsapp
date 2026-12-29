import { executeQuery, isUsingFallback, getMemoryStore, saveMemoryStore } from '../../database/db.js';
import { buildInitialConfig } from './automationTemplates.js';
import { validateAutomationConfig } from './automationValidation.service.js';
import { getButtonSetById } from '../interactiveButtons/interactiveButtons.service.js';

/**
 * Automations Management, Versioning, Results & Product Library Service
 */

function ensureMemAutomations() {
  const store = getMemoryStore();
  if (!store.automations) store.automations = [];
  if (!store.automation_versions) store.automation_versions = [];
  if (!store.automation_triggers) store.automation_triggers = [];
  if (!store.automation_sessions) store.automation_sessions = [];
  if (!store.automation_callbacks) store.automation_callbacks = [];
  if (!store.automation_session_events) store.automation_session_events = [];
  if (!store.automation_products) store.automation_products = [];
  return store;
}

function summarizeTriggers(config = {}) {
  const kws = config?.triggers?.keywords || [];
  const btns = config?.triggers?.campaignButtons || [];
  const parts = [];
  if (kws.length > 0) parts.push(`Keywords: ${kws.slice(0, 3).join(', ')}${kws.length > 3 ? ` +${kws.length - 3}` : ''}`);
  if (btns.length > 0) parts.push(`Buttons: ${btns.length}`);
  return parts.join(' • ') || 'Not configured';
}

function parseJsonSafe(val, fallback) {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'object') return val;
  try {
    return JSON.parse(val);
  } catch {
    return fallback;
  }
}

export async function listAutomations(businessId, search = '') {
  const numBiz = Number(businessId);
  const q = String(search || '').trim().toLowerCase();

  if (isUsingFallback()) {
    const store = ensureMemAutomations();
    return store.automations
      .filter(a => Number(a.business_id) === numBiz && a.status !== 'archived')
      .filter(a => !q || a.name.toLowerCase().includes(q) || (a.purpose || '').toLowerCase().includes(q))
      .sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));
  }

  let sql = `SELECT id, business_id, whatsapp_account_id, name, purpose, template_type, status, published_version_id,
                    starts_with_summary, total_conversations, total_callbacks, created_at, updated_at
             FROM automations
             WHERE business_id = ? AND status <> 'archived'`;
  const params = [numBiz];
  if (q) {
    sql += ` AND (LOWER(name) LIKE ? OR LOWER(COALESCE(purpose, '')) LIKE ?)`;
    params.push(`%${q}%`, `%${q}%`);
  }
  sql += ` ORDER BY updated_at DESC`;
  return executeQuery(sql, params);
}

export async function getAutomationById(businessId, automationId) {
  const numBiz = Number(businessId);
  const numId = Number(automationId);

  if (isUsingFallback()) {
    const store = ensureMemAutomations();
    const item = store.automations.find(a => Number(a.id) === numId && Number(a.business_id) === numBiz);
    if (!item) return null;
    return {
      ...item,
      draft_config: parseJsonSafe(item.draft_config_json, buildInitialConfig(item.template_type))
    };
  }

  const rows = await executeQuery(
    `SELECT * FROM automations WHERE id = ? AND business_id = ? LIMIT 1`,
    [numId, numBiz]
  );
  if (!rows || rows.length === 0) return null;
  const row = rows[0];
  return {
    ...row,
    draft_config: parseJsonSafe(row.draft_config_json, buildInitialConfig(row.template_type))
  };
}

export async function createAutomation(
  businessId,
  userId,
  { name, purpose = '', templateType = 'blank', whatsappAccountId = null, buttonSetId = null, buttonIds = [] }
) {
  const numBiz = Number(businessId);
  const initialConfig = buildInitialConfig(templateType);

  if (buttonSetId) {
    const btnSet = await getButtonSetById(numBiz, Number(buttonSetId)).catch(() => null);
    if (btnSet && Array.isArray(btnSet.buttons) && btnSet.buttons.length > 0) {
      const filterSet = Array.isArray(buttonIds) && buttonIds.length > 0 ? new Set(buttonIds) : null;
      const chosen = btnSet.buttons.filter((b) => !filterSet || filterSet.has(b.stable_button_id));
      const existingBtns = initialConfig.triggers?.campaignButtons || [];
      const mapped = chosen.map((b) => ({
        buttonSetId: Number(btnSet.id),
        buttonSetName: btnSet.name,
        buttonId: b.stable_button_id,
        title: b.label
      }));
      initialConfig.triggers = {
        ...(initialConfig.triggers || {}),
        campaignButtons: [...existingBtns, ...mapped]
      };
    }
  }

  const summary = summarizeTriggers(initialConfig);

  if (isUsingFallback()) {
    const store = ensureMemAutomations();
    const id = (store.automations.reduce((m, a) => Math.max(m, a.id), 0) || 0) + 1;
    const record = {
      id,
      business_id: numBiz,
      whatsapp_account_id: whatsappAccountId ? Number(whatsappAccountId) : null,
      name: String(name).trim(),
      purpose: String(purpose || '').trim(),
      template_type: templateType,
      status: 'draft',
      published_version_id: null,
      starts_with_summary: summary,
      draft_config_json: initialConfig,
      total_conversations: 0,
      total_callbacks: 0,
      created_by: userId,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    store.automations.push(record);
    saveMemoryStore();
    return { ...record, draft_config: initialConfig };
  }

  const res = await executeQuery(
    `INSERT INTO automations (business_id, whatsapp_account_id, name, purpose, template_type, status, starts_with_summary, draft_config_json, created_by)
     VALUES (?, ?, ?, ?, ?, 'draft', ?, ?, ?)`,
    [
      numBiz,
      whatsappAccountId ? Number(whatsappAccountId) : null,
      String(name).trim(),
      String(purpose || '').trim(),
      templateType,
      summary,
      JSON.stringify(initialConfig),
      userId
    ]
  );
  return getAutomationById(numBiz, res.insertId);
}

export async function updateAutomation(businessId, automationId, payload) {
  const existing = await getAutomationById(businessId, automationId);
  if (!existing) {
    const err = new Error('Automation not found');
    err.statusCode = 404;
    throw err;
  }

  const nextName = payload.name !== undefined ? String(payload.name).trim() : existing.name;
  const nextPurpose = payload.purpose !== undefined ? String(payload.purpose).trim() : existing.purpose;
  const nextWaId = payload.whatsappAccountId !== undefined ? (payload.whatsappAccountId ? Number(payload.whatsappAccountId) : null) : existing.whatsapp_account_id;
  const nextConfig = payload.draft_config || existing.draft_config;
  const summary = summarizeTriggers(nextConfig);

  if (isUsingFallback()) {
    const store = ensureMemAutomations();
    const item = store.automations.find(a => Number(a.id) === Number(automationId) && Number(a.business_id) === Number(businessId));
    item.name = nextName;
    item.purpose = nextPurpose;
    item.whatsapp_account_id = nextWaId;
    item.draft_config_json = nextConfig;
    item.starts_with_summary = summary;
    item.updated_at = new Date().toISOString();
    saveMemoryStore();
    return { ...item, draft_config: nextConfig };
  }

  await executeQuery(
    `UPDATE automations
     SET name = ?, purpose = ?, whatsapp_account_id = ?, starts_with_summary = ?, draft_config_json = ?, updated_at = NOW()
     WHERE id = ? AND business_id = ?`,
    [nextName, nextPurpose, nextWaId, summary, JSON.stringify(nextConfig), Number(automationId), Number(businessId)]
  );
  return getAutomationById(businessId, automationId);
}

export async function deleteAutomation(businessId, automationId) {
  const numBiz = Number(businessId);
  const numId = Number(automationId);
  if (isUsingFallback()) {
    const store = ensureMemAutomations();
    const idx = store.automations.findIndex(a => Number(a.id) === numId && Number(a.business_id) === numBiz);
    if (idx === -1) return false;
    store.automations.splice(idx, 1);
    store.automation_triggers = store.automation_triggers.filter(t => Number(t.automation_id) !== numId);
    saveMemoryStore();
    return true;
  }

  await executeQuery('DELETE FROM automation_triggers WHERE automation_id = ? AND business_id = ?', [numId, numBiz]);
  const res = await executeQuery('DELETE FROM automations WHERE id = ? AND business_id = ?', [numId, numBiz]);
  return res.affectedRows > 0;
}

export async function duplicateAutomation(businessId, userId, automationId) {
  const existing = await getAutomationById(businessId, automationId);
  if (!existing) {
    const err = new Error('Automation not found');
    err.statusCode = 404;
    throw err;
  }
  const created = await createAutomation(businessId, userId, {
    name: `${existing.name} (Copy)`.slice(0, 100),
    purpose: existing.purpose,
    templateType: existing.template_type,
    whatsappAccountId: existing.whatsapp_account_id
  });
  return updateAutomation(businessId, created.id, {
    draft_config: existing.draft_config
  });
}

export async function publishAutomation(businessId, userId, automationId) {
  const numBiz = Number(businessId);
  const numId = Number(automationId);
  const existing = await getAutomationById(numBiz, numId);
  if (!existing) {
    const err = new Error('Automation not found');
    err.statusCode = 404;
    throw err;
  }

  const config = existing.draft_config;
  const validation = validateAutomationConfig(config);
  if (!validation.valid) {
    const err = new Error('Automation failed pre-publish validation');
    err.statusCode = 400;
    err.code = 'AUTOMATION_VALIDATION_FAILED';
    err.validation = validation;
    throw err;
  }

  const keywords = (config.triggers?.keywords || []).map(k => String(k).trim().toUpperCase()).filter(Boolean);
  const campaignButtons = config.triggers?.campaignButtons || [];
  const summary = summarizeTriggers(config);

  if (isUsingFallback()) {
    const store = ensureMemAutomations();
    const existingVers = store.automation_versions.filter(v => Number(v.automation_id) === numId);
    const nextVerNum = existingVers.length > 0 ? Math.max(...existingVers.map(v => v.version_number)) + 1 : 1;
    const verId = (store.automation_versions.reduce((m, v) => Math.max(m, v.id), 0) || 0) + 1;
    const versionRec = {
      id: verId,
      automation_id: numId,
      business_id: numBiz,
      version_number: nextVerNum,
      config_json: JSON.parse(JSON.stringify(config)),
      published_by: userId,
      published_at: new Date().toISOString()
    };
    store.automation_versions.push(versionRec);

    store.automation_triggers = store.automation_triggers.filter(t => !(Number(t.automation_id) === numId && Number(t.business_id) === numBiz));
    for (const kw of keywords) {
      store.automation_triggers.push({
        id: store.automation_triggers.length + 1,
        automation_id: numId,
        business_id: numBiz,
        whatsapp_account_id: existing.whatsapp_account_id,
        trigger_type: 'keyword',
        keyword: kw,
        is_active: 1
      });
    }
    for (const btn of campaignButtons) {
      store.automation_triggers.push({
        id: store.automation_triggers.length + 1,
        automation_id: numId,
        business_id: numBiz,
        whatsapp_account_id: existing.whatsapp_account_id,
        trigger_type: 'campaign_button',
        button_set_id: btn.buttonSetId || null,
        button_id: btn.buttonId || null,
        button_title: btn.title || null,
        is_active: 1
      });
    }

    const auto = store.automations.find(a => Number(a.id) === numId && Number(a.business_id) === numBiz);
    auto.status = 'published';
    auto.published_version_id = verId;
    auto.starts_with_summary = summary;
    auto.updated_at = new Date().toISOString();
    saveMemoryStore();
    return { automation: { ...auto, draft_config: config }, version: versionRec, validation };
  }

  const verRows = await executeQuery(
    'SELECT COALESCE(MAX(version_number), 0) AS maxVer FROM automation_versions WHERE automation_id = ? AND business_id = ?',
    [numId, numBiz]
  );
  const nextVer = Number(verRows?.[0]?.maxVer || 0) + 1;

  const verRes = await executeQuery(
    `INSERT INTO automation_versions (automation_id, business_id, version_number, config_json, published_by)
     VALUES (?, ?, ?, ?, ?)`,
    [numId, numBiz, nextVer, JSON.stringify(config), userId]
  );
  const versionId = verRes.insertId;

  // Sync active triggers
  await executeQuery('DELETE FROM automation_triggers WHERE automation_id = ? AND business_id = ?', [numId, numBiz]);
  for (const kw of keywords) {
    await executeQuery(
      `INSERT INTO automation_triggers (automation_id, business_id, whatsapp_account_id, trigger_type, keyword, is_active)
       VALUES (?, ?, ?, 'keyword', ?, 1)`,
      [numId, numBiz, existing.whatsapp_account_id, kw]
    );
  }
  for (const btn of campaignButtons) {
    await executeQuery(
      `INSERT INTO automation_triggers (automation_id, business_id, whatsapp_account_id, trigger_type, button_set_id, button_id, button_title, is_active)
       VALUES (?, ?, ?, 'campaign_button', ?, ?, ?, 1)`,
      [numId, numBiz, existing.whatsapp_account_id, btn.buttonSetId || null, btn.buttonId || null, btn.title || null]
    );
  }

  await executeQuery(
    `UPDATE automations SET status = 'published', published_version_id = ?, starts_with_summary = ?, updated_at = NOW()
     WHERE id = ? AND business_id = ?`,
    [versionId, summary, numId, numBiz]
  );

  return {
    automation: await getAutomationById(numBiz, numId),
    version: { id: versionId, version_number: nextVer },
    validation
  };
}

export async function pauseAutomation(businessId, automationId) {
  const numBiz = Number(businessId);
  const numId = Number(automationId);
  if (isUsingFallback()) {
    const store = ensureMemAutomations();
    const auto = store.automations.find(a => Number(a.id) === numId && Number(a.business_id) === numBiz);
    if (!auto) return null;
    auto.status = 'paused';
    store.automation_triggers.forEach(t => {
      if (Number(t.automation_id) === numId) t.is_active = 0;
    });
    saveMemoryStore();
    return { ...auto, draft_config: parseJsonSafe(auto.draft_config_json, {}) };
  }
  await executeQuery(
    `UPDATE automation_triggers SET is_active = 0 WHERE automation_id = ? AND business_id = ?`,
    [numId, numBiz]
  );
  await executeQuery(
    `UPDATE automations SET status = 'paused', updated_at = NOW() WHERE id = ? AND business_id = ?`,
    [numId, numBiz]
  );
  return getAutomationById(numBiz, numId);
}

export async function getAutomationResults(businessId, automationId) {
  const numBiz = Number(businessId);
  const numId = Number(automationId);

  if (isUsingFallback()) {
    const store = ensureMemAutomations();
    const sessions = store.automation_sessions.filter(s => Number(s.business_id) === numBiz && Number(s.automation_id) === numId);
    const total = sessions.length;
    const active = sessions.filter(s => s.status === 'active').length;
    const completed = sessions.filter(s => s.status === 'completed').length;
    const handedOver = sessions.filter(s => s.status === 'handed_over').length;
    const callbacks = store.automation_callbacks.filter(c => Number(c.business_id) === numBiz && Number(c.automation_id) === numId).length;
    const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0;
    const dropOffRate = total > 0 ? Math.round(((total - completed) / total) * 100) : 0;
    return { totalConversations: total, activeConversations: active, completedConversations: completed, callbackRequests: callbacks, humanHandoverCount: handedOver, completionRate, dropOffRate };
  }

  const [stats] = await executeQuery(
    `SELECT COUNT(*) AS totalConversations,
            SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS activeConversations,
            SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completedConversations,
            SUM(CASE WHEN status = 'handed_over' THEN 1 ELSE 0 END) AS humanHandoverCount
     FROM automation_sessions
     WHERE business_id = ? AND automation_id = ?`,
    [numBiz, numId]
  );
  const [cbStats] = await executeQuery(
    `SELECT COUNT(*) AS callbackRequests FROM automation_callbacks WHERE business_id = ? AND automation_id = ?`,
    [numBiz, numId]
  );

  const total = Number(stats?.totalConversations || 0);
  const completed = Number(stats?.completedConversations || 0);
  return {
    totalConversations: total,
    activeConversations: Number(stats?.activeConversations || 0),
    completedConversations: completed,
    callbackRequests: Number(cbStats?.callbackRequests || 0),
    humanHandoverCount: Number(stats?.humanHandoverCount || 0),
    completionRate: total > 0 ? Math.round((completed / total) * 100) : 0,
    dropOffRate: total > 0 ? Math.round(((total - completed) / total) * 100) : 0
  };
}

export async function getAutomationConversations(businessId, automationId, search = '') {
  const numBiz = Number(businessId);
  const numId = Number(automationId);
  const q = String(search || '').trim().toLowerCase();

  if (isUsingFallback()) {
    const store = ensureMemAutomations();
    return store.automation_sessions
      .filter(s => Number(s.business_id) === numBiz && Number(s.automation_id) === numId)
      .filter(s => !q || (s.customer_phone || '').includes(q))
      .reverse();
  }

  let sql = `SELECT s.id, s.customer_phone, s.current_step_id, s.status, s.callback_requested, s.started_at, s.assigned_user_id,
                    CONCAT(COALESCE(c.first_name, ''), ' ', COALESCE(c.last_name, '')) AS contact_name,
                    u.name AS assigned_agent_name
             FROM automation_sessions s
             LEFT JOIN contacts c ON c.id = s.contact_id
             LEFT JOIN users u ON u.id = s.assigned_user_id
             WHERE s.business_id = ? AND s.automation_id = ?`;
  const params = [numBiz, numId];
  if (q) {
    sql += ` AND (s.customer_phone LIKE ? OR LOWER(COALESCE(c.first_name, '')) LIKE ?)`;
    params.push(`%${q}%`, `%${q}%`);
  }
  sql += ` ORDER BY s.started_at DESC LIMIT 100`;
  return executeQuery(sql, params);
}

export async function getAutomationVersions(businessId, automationId) {
  const numBiz = Number(businessId);
  const numId = Number(automationId);
  if (isUsingFallback()) {
    const store = ensureMemAutomations();
    return store.automation_versions
      .filter(v => Number(v.business_id) === numBiz && Number(v.automation_id) === numId)
      .sort((a, b) => b.version_number - a.version_number);
  }
  return executeQuery(
    `SELECT id, automation_id, version_number, published_by, published_at
     FROM automation_versions
     WHERE business_id = ? AND automation_id = ?
     ORDER BY version_number DESC`,
    [numBiz, numId]
  );
}

// Product Library CRUD
export async function listProducts(businessId) {
  const numBiz = Number(businessId);
  if (isUsingFallback()) {
    const store = ensureMemAutomations();
    return store.automation_products.filter(p => Number(p.business_id) === numBiz && p.is_active);
  }
  return executeQuery(
    'SELECT * FROM automation_products WHERE business_id = ? AND is_active = 1 ORDER BY id DESC',
    [numBiz]
  );
}

export async function createProduct(businessId, { name, sku = '', price = 0, currency = 'INR', description = '', image_url = '', product_url = '' }) {
  const numBiz = Number(businessId);
  if (isUsingFallback()) {
    const store = ensureMemAutomations();
    const id = (store.automation_products.reduce((m, p) => Math.max(m, p.id), 0) || 0) + 1;
    const rec = { id, business_id: numBiz, name, sku, price: Number(price || 0), currency, description, image_url, product_url, is_active: 1, created_at: new Date().toISOString() };
    store.automation_products.push(rec);
    saveMemoryStore();
    return rec;
  }
  const res = await executeQuery(
    `INSERT INTO automation_products (business_id, name, sku, price, currency, description, image_url, product_url)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [numBiz, name, sku || null, Number(price || 0), currency, description || null, image_url || null, product_url || null]
  );
  const rows = await executeQuery('SELECT * FROM automation_products WHERE id = ? LIMIT 1', [res.insertId]);
  return rows[0];
}

export async function getProductById(businessId, productId) {
  const numBiz = Number(businessId);
  const numId = Number(productId);
  if (isUsingFallback()) {
    const store = ensureMemAutomations();
    return store.automation_products.find(x => Number(x.id) === numId && Number(x.business_id) === numBiz && x.is_active) || null;
  }
  const rows = await executeQuery(
    'SELECT * FROM automation_products WHERE id = ? AND business_id = ? AND is_active = 1 LIMIT 1',
    [numId, numBiz]
  );
  return rows[0] || null;
}

export async function updateProduct(businessId, productId, payload = {}) {
  const existing = await getProductById(businessId, productId);
  if (!existing) return null;

  const nextName = payload.name !== undefined ? String(payload.name).trim() : existing.name;
  const nextSku = payload.sku !== undefined ? (payload.sku || null) : existing.sku;
  const nextPrice = payload.price !== undefined ? Number(payload.price || 0) : Number(existing.price || 0);
  const nextCurrency = payload.currency !== undefined ? (payload.currency || 'INR') : existing.currency;
  const nextDesc = payload.description !== undefined ? (payload.description || null) : existing.description;
  const nextImg = payload.image_url !== undefined ? (payload.image_url || null) : existing.image_url;
  const nextUrl = payload.product_url !== undefined ? (payload.product_url || null) : existing.product_url;

  if (isUsingFallback()) {
    existing.name = nextName;
    existing.sku = nextSku;
    existing.price = nextPrice;
    existing.currency = nextCurrency;
    existing.description = nextDesc;
    existing.image_url = nextImg;
    existing.product_url = nextUrl;
    saveMemoryStore();
    return existing;
  }

  await executeQuery(
    `UPDATE automation_products
     SET name = ?, sku = ?, price = ?, currency = ?, description = ?, image_url = ?, product_url = ?
     WHERE id = ? AND business_id = ?`,
    [nextName, nextSku, nextPrice, nextCurrency, nextDesc, nextImg, nextUrl, Number(productId), Number(businessId)]
  );
  return getProductById(businessId, productId);
}

export async function deleteProduct(businessId, productId) {
  const numBiz = Number(businessId);
  const numId = Number(productId);
  if (isUsingFallback()) {
    const store = ensureMemAutomations();
    const p = store.automation_products.find(x => Number(x.id) === numId && Number(x.business_id) === numBiz);
    if (!p) return false;
    p.is_active = 0;
    saveMemoryStore();
    return true;
  }
  const res = await executeQuery('UPDATE automation_products SET is_active = 0 WHERE id = ? AND business_id = ?', [numId, numBiz]);
  return res.affectedRows > 0;
}

export async function checkKeywordConflicts(businessId, automationId, keywords = [], whatsappAccountId = null) {
  const numBiz = Number(businessId);
  const numId = Number(automationId);
  const normalized = [...new Set(
    (Array.isArray(keywords) ? keywords : [keywords])
      .map(k => String(k || '').trim().toLowerCase())
      .filter(Boolean)
  )];

  if (normalized.length === 0) {
    return { conflicts: [], available: [] };
  }

  let otherAutomations = [];
  let activeTriggers = [];

  if (isUsingFallback()) {
    const store = ensureMemAutomations();
    otherAutomations = store.automations.filter(
      a => Number(a.business_id) === numBiz && Number(a.id) !== numId && a.status !== 'archived'
    );
    activeTriggers = (store.automation_triggers || []).filter(
      t => Number(t.business_id) === numBiz && Number(t.automation_id) !== numId && t.trigger_type === 'keyword' && Number(t.is_active) === 1
    );
  } else {
    otherAutomations = await executeQuery(
      `SELECT id, name, status, whatsapp_account_id, draft_config_json
       FROM automations
       WHERE business_id = ? AND id <> ? AND status <> 'archived'`,
      [numBiz, numId]
    );
    activeTriggers = await executeQuery(
      `SELECT automation_id, whatsapp_account_id, keyword
       FROM automation_triggers
       WHERE business_id = ? AND automation_id <> ? AND trigger_type = 'keyword' AND is_active = 1`,
      [numBiz, numId]
    );
  }

  const targetWa = whatsappAccountId ? Number(whatsappAccountId) : null;
  const isSameChannelScope = (otherWaRaw) => {
    const otherWa = otherWaRaw ? Number(otherWaRaw) : null;
    if (targetWa && otherWa && targetWa !== otherWa) return false;
    return true;
  };

  // Map lowercase keyword -> conflict info
  const usedMap = new Map();
  for (const other of otherAutomations) {
    if (!isSameChannelScope(other.whatsapp_account_id)) continue;
    const cfg = parseJsonSafe(other.draft_config_json, {});
    const kws = Array.isArray(cfg?.triggers?.keywords) ? cfg.triggers.keywords : [];
    for (const k of kws) {
      const low = String(k || '').trim().toLowerCase();
      if (low && !usedMap.has(low)) {
        usedMap.set(low, {
          keyword: low,
          automationId: other.id,
          automationName: other.name,
          status: other.status
        });
      }
    }
  }

  // Also include active published triggers in case draft changed after publish
  const autoById = new Map(otherAutomations.map(a => [Number(a.id), a]));
  for (const trig of activeTriggers) {
    if (!isSameChannelScope(trig.whatsapp_account_id)) continue;
    const low = String(trig.keyword || '').trim().toLowerCase();
    const other = autoById.get(Number(trig.automation_id));
    if (low && other && !usedMap.has(low)) {
      usedMap.set(low, {
        keyword: low,
        automationId: other.id,
        automationName: other.name,
        status: other.status
      });
    }
  }

  const conflicts = [];
  const available = [];
  for (const kw of normalized) {
    if (usedMap.has(kw)) {
      conflicts.push(usedMap.get(kw));
    } else {
      available.push(kw);
    }
  }

  return { conflicts, available };
}

export async function listCallbacks(businessId) {
  const numBiz = Number(businessId);
  if (isUsingFallback()) {
    const store = ensureMemAutomations();
    return store.automation_callbacks.filter(c => Number(c.business_id) === numBiz).reverse();
  }
  return executeQuery(
    `SELECT cb.*, a.name AS automation_name
     FROM automation_callbacks cb
     LEFT JOIN automations a ON a.id = cb.automation_id
     WHERE cb.business_id = ?
     ORDER BY cb.requested_at DESC LIMIT 100`,
    [numBiz]
  );
}

export default {
  listAutomations,
  getAutomationById,
  createAutomation,
  updateAutomation,
  deleteAutomation,
  duplicateAutomation,
  publishAutomation,
  pauseAutomation,
  getAutomationResults,
  getAutomationConversations,
  getAutomationVersions,
  listProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
  checkKeywordConflicts,
  listCallbacks
};
