import crypto from 'crypto';
import { executeQuery, isUsingFallback } from '../../database/db.js';
import { MetaCloudApiClient } from '../whatsapp/metaClient.js';
import { getAccountWithCredentials } from '../whatsapp/whatsapp.service.js';
import { startAutomationById } from '../automations/automationEngine.service.js';
import { emitToConversation, emitToTenant } from '../../socket.js';

let tablesReady = false;

export async function ensureInteractiveButtonsTables() {
  if (tablesReady || isUsingFallback()) return;

  await executeQuery(`
    CREATE TABLE IF NOT EXISTS interactive_button_sets (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      business_id BIGINT UNSIGNED NOT NULL,
      name VARCHAR(120) NOT NULL,
      set_type ENUM('Quick Reply', 'Feedback', 'CTA Link') NOT NULL DEFAULT 'Quick Reply',
      delivery_type VARCHAR(30) NOT NULL DEFAULT 'Buttons',
      header_text VARCHAR(60) NULL,
      body_text TEXT NOT NULL,
      footer_text VARCHAR(60) NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_ibs_biz (business_id, updated_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  await executeQuery(`
    CREATE TABLE IF NOT EXISTS interactive_button_items (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      button_set_id BIGINT UNSIGNED NOT NULL,
      business_id BIGINT UNSIGNED NOT NULL,
      stable_button_id VARCHAR(80) NOT NULL,
      label VARCHAR(40) NOT NULL,
      url VARCHAR(500) NULL,
      action_type ENUM('none', 'start_automation', 'update_lead_status', 'add_tag', 'assign_agent') NOT NULL DEFAULT 'none',
      automation_id BIGINT UNSIGNED NULL,
      lead_status VARCHAR(80) NULL,
      tag_name VARCHAR(80) NULL,
      assign_user_id BIGINT UNSIGNED NULL,
      tap_count INT UNSIGNED NOT NULL DEFAULT 0,
      sort_order INT NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_ibi_set (button_set_id, sort_order),
      INDEX idx_ibi_stable (business_id, stable_button_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  await executeQuery(`
    CREATE TABLE IF NOT EXISTS interactive_button_taps (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      business_id BIGINT UNSIGNED NOT NULL,
      button_set_id BIGINT UNSIGNED NOT NULL,
      button_item_id BIGINT UNSIGNED NOT NULL,
      stable_button_id VARCHAR(80) NOT NULL,
      contact_id BIGINT UNSIGNED NULL,
      conversation_id BIGINT UNSIGNED NULL,
      customer_phone VARCHAR(40) NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_ibt_biz (business_id, created_at),
      INDEX idx_ibt_set (button_set_id, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  tablesReady = true;
}

function validateAndNormalizeSet(payload = {}) {
  const name = String(payload.name || '').trim();
  if (!name) {
    const err = new Error('Button set name is required.');
    err.statusCode = 400;
    throw err;
  }

  const rawType = payload.set_type || payload.setType || 'Quick Reply';
  const setType = ['Quick Reply', 'Feedback', 'CTA Link'].includes(rawType) ? rawType : 'Quick Reply';
  const rawDelivery = payload.delivery_type || payload.deliveryType || (setType === 'CTA Link' ? 'CTA' : 'Buttons');
  const deliveryType = setType === 'CTA Link' ? 'CTA' : (rawDelivery === 'Keyword list' ? 'Keyword list' : 'Buttons');
  const bodyText = String(payload.body_text || payload.bodyText || '').trim();
  if (!bodyText) {
    const err = new Error('Message body text is required.');
    err.statusCode = 400;
    throw err;
  }

  const headerText = payload.header_text || payload.headerText ? String(payload.header_text || payload.headerText).trim().slice(0, 60) : null;
  const footerText = payload.footer_text || payload.footerText ? String(payload.footer_text || payload.footerText).trim().slice(0, 60) : null;

  const rawButtons = Array.isArray(payload.buttons) ? payload.buttons : [];
  if (rawButtons.length === 0) {
    const err = new Error('Add at least 1 button.');
    err.statusCode = 400;
    throw err;
  }

  if (deliveryType === 'Buttons' && rawButtons.length > 3) {
    const err = new Error('WhatsApp allows at most 3 reply buttons per message.');
    err.statusCode = 400;
    throw err;
  }

  if (deliveryType === 'CTA' && rawButtons.length > 2) {
    const err = new Error('CTA Link sets support up to 2 link buttons.');
    err.statusCode = 400;
    throw err;
  }

  const buttons = rawButtons.map((b, idx) => {
    const label = String(b.label || '').trim();
    if (!label) {
      const err = new Error(`Button #${idx + 1} label is required.`);
      err.statusCode = 400;
      throw err;
    }
    if (deliveryType === 'Buttons' && label.length > 20) {
      const err = new Error(`Button "${label}" exceeds WhatsApp's 20-character limit.`);
      err.statusCode = 400;
      throw err;
    }
    if (deliveryType === 'CTA' && label.length > 25) {
      const err = new Error(`CTA label "${label}" exceeds 25 characters.`);
      err.statusCode = 400;
      throw err;
    }

    const url = deliveryType === 'CTA' ? String(b.url || '').trim() : null;
    if (deliveryType === 'CTA' && !/^https?:\/\//i.test(url || '')) {
      const err = new Error(`CTA button "${label}" requires a valid https:// or http:// URL.`);
      err.statusCode = 400;
      throw err;
    }

    const actionType = ['none', 'start_automation', 'update_lead_status', 'add_tag', 'assign_agent'].includes(b.action_type)
      ? b.action_type
      : 'none';

    return {
      id: b.id ? Number(b.id) : null,
      stable_button_id: b.stable_button_id && String(b.stable_button_id).trim()
        ? String(b.stable_button_id).trim()
        : `btn_${crypto.randomBytes(4).toString('hex')}`,
      label,
      url,
      action_type: actionType,
      automation_id: actionType === 'start_automation' && b.automation_id ? Number(b.automation_id) : null,
      lead_status: actionType === 'update_lead_status' && b.lead_status ? String(b.lead_status).trim() : null,
      tag_name: actionType === 'add_tag' && b.tag_name ? String(b.tag_name).trim() : null,
      assign_user_id: actionType === 'assign_agent' && b.assign_user_id ? Number(b.assign_user_id) : null,
      sort_order: idx
    };
  });

  return { name, setType, deliveryType, headerText, bodyText, footerText, buttons };
}

export async function listButtonSets(businessId) {
  await ensureInteractiveButtonsTables();
  if (isUsingFallback()) return [];
  const numBiz = Number(businessId);

  const sets = await executeQuery(
    `SELECT s.*,
            (SELECT COUNT(*) FROM interactive_button_items i WHERE i.button_set_id = s.id) AS options_count,
            (SELECT COALESCE(SUM(i.tap_count), 0) FROM interactive_button_items i WHERE i.button_set_id = s.id) AS total_taps
     FROM interactive_button_sets s
     WHERE s.business_id = ?
     ORDER BY s.updated_at DESC, s.id DESC`,
    [numBiz]
  );

  const items = await executeQuery(
    `SELECT * FROM interactive_button_items WHERE business_id = ? ORDER BY sort_order ASC, id ASC`,
    [numBiz]
  );

  const bySet = new Map();
  for (const item of items || []) {
    if (!bySet.has(item.button_set_id)) bySet.set(item.button_set_id, []);
    bySet.get(item.button_set_id).push(item);
  }

  return (sets || []).map((s) => ({
    ...s,
    options_count: Number(s.options_count || 0),
    total_taps: Number(s.total_taps || 0),
    buttons: bySet.get(s.id) || []
  }));
}

export async function getButtonSetById(businessId, setId) {
  const sets = await listButtonSets(businessId);
  return sets.find((s) => Number(s.id) === Number(setId)) || null;
}

export async function createButtonSet(businessId, payload) {
  await ensureInteractiveButtonsTables();
  const numBiz = Number(businessId);
  const data = validateAndNormalizeSet(payload);

  const ins = await executeQuery(
    `INSERT INTO interactive_button_sets (business_id, name, set_type, delivery_type, header_text, body_text, footer_text)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [numBiz, data.name, data.setType, data.deliveryType, data.headerText, data.bodyText, data.footerText]
  );
  const setId = ins.insertId;

  for (const b of data.buttons) {
    await executeQuery(
      `INSERT INTO interactive_button_items
       (button_set_id, business_id, stable_button_id, label, url, action_type, automation_id, lead_status, tag_name, assign_user_id, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [setId, numBiz, b.stable_button_id, b.label, b.url, b.action_type, b.automation_id, b.lead_status, b.tag_name, b.assign_user_id, b.sort_order]
    );
  }

  const all = await listButtonSets(numBiz);
  return all.find((s) => s.id === setId) || null;
}

export async function updateButtonSet(businessId, setId, payload) {
  await ensureInteractiveButtonsTables();
  const numBiz = Number(businessId);
  const numSetId = Number(setId);
  const data = validateAndNormalizeSet(payload);

  const existing = await executeQuery(
    'SELECT id FROM interactive_button_sets WHERE id = ? AND business_id = ? LIMIT 1',
    [numSetId, numBiz]
  );
  if (!existing?.length) {
    const err = new Error('Interactive button set not found.');
    err.statusCode = 404;
    throw err;
  }

  await executeQuery(
    `UPDATE interactive_button_sets
     SET name = ?, set_type = ?, delivery_type = ?, header_text = ?, body_text = ?, footer_text = ?
     WHERE id = ? AND business_id = ?`,
    [data.name, data.setType, data.deliveryType, data.headerText, data.bodyText, data.footerText, numSetId, numBiz]
  );

  // Preserve stable_button_id and tap_count for existing items
  const existingItems = await executeQuery(
    'SELECT id, stable_button_id FROM interactive_button_items WHERE button_set_id = ? AND business_id = ?',
    [numSetId, numBiz]
  );
  const keepIds = [];

  for (const b of data.buttons) {
    const match = (existingItems || []).find(
      (ei) => (b.id && ei.id === b.id) || (b.stable_button_id && ei.stable_button_id === b.stable_button_id)
    );
    if (match) {
      keepIds.push(match.id);
      await executeQuery(
        `UPDATE interactive_button_items
         SET label = ?, url = ?, action_type = ?, automation_id = ?, lead_status = ?, tag_name = ?, assign_user_id = ?, sort_order = ?
         WHERE id = ? AND business_id = ?`,
        [b.label, b.url, b.action_type, b.automation_id, b.lead_status, b.tag_name, b.assign_user_id, b.sort_order, match.id, numBiz]
      );
    } else {
      const insItem = await executeQuery(
        `INSERT INTO interactive_button_items
         (button_set_id, business_id, stable_button_id, label, url, action_type, automation_id, lead_status, tag_name, assign_user_id, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [numSetId, numBiz, b.stable_button_id, b.label, b.url, b.action_type, b.automation_id, b.lead_status, b.tag_name, b.assign_user_id, b.sort_order]
      );
      keepIds.push(insItem.insertId);
    }
  }

  for (const ei of existingItems || []) {
    if (!keepIds.includes(ei.id)) {
      await executeQuery('DELETE FROM interactive_button_items WHERE id = ? AND business_id = ?', [ei.id, numBiz]);
    }
  }

  const all = await listButtonSets(numBiz);
  return all.find((s) => s.id === numSetId) || null;
}

export async function duplicateButtonSet(businessId, setId) {
  const numBiz = Number(businessId);
  const all = await listButtonSets(numBiz);
  const source = all.find((s) => s.id === Number(setId));
  if (!source) {
    const err = new Error('Interactive button set not found.');
    err.statusCode = 404;
    throw err;
  }

  return createButtonSet(numBiz, {
    name: `${source.name}_copy`,
    set_type: source.set_type,
    header_text: source.header_text,
    body_text: source.body_text,
    footer_text: source.footer_text,
    buttons: (source.buttons || []).map((b) => ({
      label: b.label,
      url: b.url,
      action_type: b.action_type,
      automation_id: b.automation_id,
      lead_status: b.lead_status,
      tag_name: b.tag_name,
      assign_user_id: b.assign_user_id
    }))
  });
}

export async function deleteButtonSet(businessId, setId) {
  await ensureInteractiveButtonsTables();
  const numBiz = Number(businessId);
  const numSetId = Number(setId);
  await executeQuery('DELETE FROM interactive_button_items WHERE button_set_id = ? AND business_id = ?', [numSetId, numBiz]);
  await executeQuery('DELETE FROM interactive_button_sets WHERE id = ? AND business_id = ?', [numSetId, numBiz]);
  return { deleted: true };
}

export async function getInteractiveButtonAnalytics(businessId) {
  await ensureInteractiveButtonsTables();
  if (isUsingFallback()) return { totalSets: 0, totalTaps: 0, topButtons: [], recentTaps: [] };
  const numBiz = Number(businessId);

  const [setCnt] = await executeQuery('SELECT COUNT(*) AS cnt FROM interactive_button_sets WHERE business_id = ?', [numBiz]);
  const [tapCnt] = await executeQuery('SELECT COALESCE(SUM(tap_count), 0) AS cnt FROM interactive_button_items WHERE business_id = ?', [numBiz]);
  const topButtons = await executeQuery(
    `SELECT i.id, i.stable_button_id, i.label, i.action_type, i.tap_count, s.name AS set_name, s.set_type
     FROM interactive_button_items i
     JOIN interactive_button_sets s ON s.id = i.button_set_id
     WHERE i.business_id = ?
     ORDER BY i.tap_count DESC, i.id DESC
     LIMIT 15`,
    [numBiz]
  );
  const recentTaps = await executeQuery(
    `SELECT t.id, t.customer_phone, t.stable_button_id, t.created_at, i.label, s.name AS set_name
     FROM interactive_button_taps t
     LEFT JOIN interactive_button_items i ON i.id = t.button_item_id
     LEFT JOIN interactive_button_sets s ON s.id = t.button_set_id
     WHERE t.business_id = ?
     ORDER BY t.created_at DESC, t.id DESC
     LIMIT 25`,
    [numBiz]
  );

  return {
    totalSets: Number(setCnt?.cnt || 0),
    totalTaps: Number(tapCnt?.cnt || 0),
    topButtons: topButtons || [],
    recentTaps: recentTaps || []
  };
}

export async function recordCtaRedirectTap(buttonItemId) {
  await ensureInteractiveButtonsTables();
  if (isUsingFallback()) return null;
  const rows = await executeQuery(
    'SELECT * FROM interactive_button_items WHERE id = ? LIMIT 1',
    [Number(buttonItemId)]
  );
  const item = rows?.[0];
  if (!item || !item.url) return null;

  await executeQuery('UPDATE interactive_button_items SET tap_count = tap_count + 1 WHERE id = ?', [item.id]);
  await executeQuery(
    `INSERT INTO interactive_button_taps (business_id, button_set_id, button_item_id, stable_button_id)
     VALUES (?, ?, ?, ?)`,
    [item.business_id, item.button_set_id, item.id, item.stable_button_id]
  );
  return item.url;
}

export async function sendButtonSetToConversation(businessId, setId, conversationId, basePublicUrl = '') {
  await ensureInteractiveButtonsTables();
  const numBiz = Number(businessId);
  const numConvId = Number(conversationId);

  const all = await listButtonSets(numBiz);
  const buttonSet = all.find((s) => s.id === Number(setId));
  if (!buttonSet) {
    const err = new Error('Interactive button set not found.');
    err.statusCode = 404;
    throw err;
  }

  const convRows = await executeQuery(
    'SELECT * FROM whatsapp_conversations WHERE id = ? AND business_id = ? LIMIT 1',
    [numConvId, numBiz]
  );
  const conv = convRows?.[0];
  if (!conv) {
    const err = new Error('Conversation not found.');
    err.statusCode = 404;
    throw err;
  }

  const expiry = conv.service_window_expires_at ? new Date(conv.service_window_expires_at) : null;
  if (!expiry || new Date() >= expiry) {
    const err = new Error('24-hour customer service window has expired. Interactive button sets can only be sent inside the 24h window.');
    err.statusCode = 403;
    throw err;
  }

  const authAccount = await getAccountWithCredentials(numBiz, conv.whatsapp_account_id);
  if (!authAccount?.decryptedToken) {
    const err = new Error('No connected WhatsApp account found.');
    err.statusCode = 400;
    throw err;
  }

  const client = new MetaCloudApiClient(authAccount.decryptedToken, authAccount.phone_number_id, authAccount.waba_id);
  let metaResult;
  let storedBody = buttonSet.body_text;

  if (buttonSet.delivery_type === 'CTA') {
    const linkLines = (buttonSet.buttons || []).map((b) => {
      const trackUrl = basePublicUrl
        ? `${basePublicUrl}/api/interactive-buttons/r/${b.id}`
        : b.url;
      return `🔗 ${b.label}: ${trackUrl}`;
    });
    storedBody = `${buttonSet.body_text}\n\n${linkLines.join('\n')}`;
    metaResult = await client.sendTextMessage({
      recipientPhone: conv.customer_phone,
      textBody: storedBody
    });
  } else {
    metaResult = await client.sendInteractiveButtonsMessage({
      recipientPhone: conv.customer_phone,
      headerText: buttonSet.header_text || null,
      bodyText: buttonSet.body_text,
      footerText: buttonSet.footer_text || null,
      buttons: (buttonSet.buttons || []).slice(0, 3).map((b) => ({
        id: b.stable_button_id,
        title: b.label
      }))
    });
  }

  const metaMessageId = metaResult?.messages?.[0]?.id || `wamid.btn_${Date.now()}`;
  const insMsg = await executeQuery(
    `INSERT INTO whatsapp_messages
     (business_id, conversation_id, contact_id, whatsapp_account_id, meta_message_id, direction, message_type, message_body, message_status, sent_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'OUTBOUND', 'interactive', ?, 'sent', NOW(), NOW(), NOW())`,
    [numBiz, numConvId, conv.contact_id, authAccount.id, metaMessageId, storedBody]
  );

  await executeQuery(
    `UPDATE whatsapp_conversations SET last_message_text = ?, last_message_at = NOW(), updated_at = NOW() WHERE id = ?`,
    [storedBody, numConvId]
  );

  const [createdMsg] = await executeQuery('SELECT * FROM whatsapp_messages WHERE id = ? LIMIT 1', [insMsg.insertId]);
  if (createdMsg) {
    emitToConversation(numConvId, 'inbox:new_message', { message: createdMsg });
    emitToTenant(numBiz, 'inbox:new_message', { message: createdMsg, conversation: conv });
  }
  return createdMsg;
}

export async function handleInteractiveButtonTap({
  businessId,
  whatsappAccountId,
  conversationId,
  contactId,
  customerPhone,
  customerName = '',
  replyId = null,
  replyTitle = null
}) {
  await ensureInteractiveButtonsTables();
  if (isUsingFallback()) return { matched: false, startedAutomation: false };
  const numBiz = Number(businessId);
  if (!numBiz || (!replyId && !replyTitle)) return { matched: false, startedAutomation: false };

  let item = null;
  if (replyId) {
    const rows = await executeQuery(
      'SELECT * FROM interactive_button_items WHERE business_id = ? AND stable_button_id = ? LIMIT 1',
      [numBiz, String(replyId).trim()]
    );
    item = rows?.[0] || null;
  }
  if (!item && replyTitle) {
    const rows = await executeQuery(
      'SELECT * FROM interactive_button_items WHERE business_id = ? AND LOWER(label) = LOWER(?) ORDER BY id DESC LIMIT 1',
      [numBiz, String(replyTitle).trim()]
    );
    item = rows?.[0] || null;
  }
  if (!item) return { matched: false, startedAutomation: false };

  await executeQuery('UPDATE interactive_button_items SET tap_count = tap_count + 1 WHERE id = ?', [item.id]);
  await executeQuery(
    `INSERT INTO interactive_button_taps (business_id, button_set_id, button_item_id, stable_button_id, contact_id, conversation_id, customer_phone)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [numBiz, item.button_set_id, item.id, item.stable_button_id, contactId || null, conversationId || null, customerPhone || null]
  );

  let startedAutomation = false;

  if (item.action_type === 'update_lead_status' && item.lead_status && customerPhone) {
    const existingLead = await executeQuery(
      'SELECT id FROM leads WHERE business_id = ? AND phone = ? LIMIT 1',
      [numBiz, customerPhone]
    );
    if (existingLead?.[0]?.id) {
      await executeQuery('UPDATE leads SET status = ?, updated_at = NOW() WHERE id = ?', [item.lead_status, existingLead[0].id]);
    } else {
      await executeQuery(
        `INSERT INTO leads (business_id, name, phone, status, source, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'Interactive Button', NOW(), NOW())`,
        [numBiz, customerName || customerPhone, customerPhone, item.lead_status]
      );
    }
  } else if (item.action_type === 'add_tag' && item.tag_name && contactId) {
    const [cRow] = await executeQuery('SELECT tags FROM contacts WHERE id = ? AND business_id = ? LIMIT 1', [contactId, numBiz]);
    let tags = [];
    if (cRow?.tags) {
      try {
        tags = typeof cRow.tags === 'string' ? JSON.parse(cRow.tags) : (Array.isArray(cRow.tags) ? cRow.tags : []);
      } catch {
        tags = String(cRow.tags).split(',').map((s) => s.trim()).filter(Boolean);
      }
    }
    if (!tags.includes(item.tag_name)) {
      tags.push(item.tag_name);
      await executeQuery('UPDATE contacts SET tags = ?, updated_at = NOW() WHERE id = ?', [JSON.stringify(tags), contactId]);
    }
  } else if (item.action_type === 'assign_agent' && item.assign_user_id && conversationId) {
    await executeQuery(
      'UPDATE whatsapp_conversations SET assigned_agent_id = ?, updated_at = NOW() WHERE id = ? AND business_id = ?',
      [item.assign_user_id, conversationId, numBiz]
    );
  } else if (item.action_type === 'start_automation' && item.automation_id) {
    const res = await startAutomationById({
      businessId: numBiz,
      automationId: item.automation_id,
      whatsappAccountId,
      conversationId,
      contactId,
      customerPhone,
      customerName
    });
    startedAutomation = Boolean(res?.started);
  }

  return { matched: true, buttonItemId: item.id, actionType: item.action_type, startedAutomation };
}
