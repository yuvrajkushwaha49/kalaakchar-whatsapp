import { executeQuery, isUsingFallback, getMemoryStore, saveMemoryStore } from '../../database/db.js';
import { MetaCloudApiClient } from '../whatsapp/metaClient.js';
import { getAccountWithCredentials } from '../whatsapp/whatsapp.service.js';
import { RESERVED_KEYWORDS, DEFAULT_FALLBACK_CONFIG } from './automationTemplates.js';
import { emitToTenant } from '../../socket.js';
import logger from '../../utils/logger.js';

/**
 * PHASE 9: EVENT-DRIVEN WHATSAPP AUTOMATION EXECUTION ENGINE
 * - Active session priority (never accidentally starts another keyword bot mid-flow)
 * - STOP / opt-out handling
 * - Interactive button reply, list reply, question variable capture, fallback & callback limit
 * - Idempotent callback lead creation (no duplicate callback leads per session)
 * - Human handover with Inbox assignment
 * - Reuses MetaCloudApiClient & enforces 24-hour customer service window
 */

function parseJsonSafe(val, fallback) {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'object') return val;
  try {
    return JSON.parse(val);
  } catch {
    return fallback;
  }
}

function substituteVars(text, vars = {}) {
  return String(text || '').replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (m, key) => {
    const val = vars[key];
    return val !== undefined && val !== null && val !== '' ? String(val) : (key === 'name' ? 'there' : m);
  });
}

async function getMetaClientForBusiness(businessId, whatsappAccountId = null) {
  if (isUsingFallback()) {
    return new MetaCloudApiClient(null, 'mock_phone_id', 'mock_waba_id');
  }
  let authAccount = null;
  if (whatsappAccountId) {
    try {
      authAccount = await getAccountWithCredentials(businessId, whatsappAccountId);
    } catch (_) {
      authAccount = null;
    }
  }
  if (!authAccount || !authAccount.decryptedToken || authAccount.status !== 'connected') {
    try {
      const fallbackAccount = await getAccountWithCredentials(businessId, null);
      if (fallbackAccount && fallbackAccount.decryptedToken) {
        authAccount = fallbackAccount;
      }
    } catch (_) {}
  }

  let tokenToUse = authAccount?.decryptedToken;
  if (!tokenToUse || tokenToUse.includes('mock_') || tokenToUse === 'null') {
    tokenToUse = process.env.META_ACCESS_TOKEN || process.env.WHATSAPP_TOKEN || '';
  }

  const phoneIdToUse = authAccount?.phone_number_id || null;
  const wabaIdToUse = authAccount?.waba_id || null;
  if (!tokenToUse || !phoneIdToUse) {
    logger.warn('[AutomationEngine] No valid WhatsApp token/phone_number_id found for business', { businessId, whatsappAccountId });
  }
  return new MetaCloudApiClient(tokenToUse, phoneIdToUse, wabaIdToUse);
}

async function persistOutboundAutomationMessage({ businessId, conversationId, contactId, whatsappAccountId, recipientPhone, messageBody, messageType = 'text', metaResult }) {
  const metaMsgId = metaResult?.messages?.[0]?.id || `wamid.auto_${Date.now().toString(36)}`;
  if (isUsingFallback()) {
    const store = getMemoryStore();
    if (!store.whatsapp_messages) store.whatsapp_messages = [];
    const msg = {
      id: store.whatsapp_messages.length + 1,
      business_id: Number(businessId),
      conversation_id: conversationId,
      contact_id: contactId,
      whatsapp_account_id: whatsappAccountId,
      meta_message_id: metaMsgId,
      direction: 'OUTBOUND',
      message_type: messageType,
      message_body: messageBody,
      message_status: 'sent',
      sent_at: new Date().toISOString(),
      created_at: new Date().toISOString()
    };
    store.whatsapp_messages.push(msg);
    saveMemoryStore();
    emitToTenant(Number(businessId), 'inbox:new_message', { message: msg, conversation: { id: conversationId, last_message_text: messageBody } });
    return msg;
  }

  if (conversationId && contactId && whatsappAccountId) {
    const res = await executeQuery(
      `INSERT INTO whatsapp_messages
       (business_id, conversation_id, contact_id, whatsapp_account_id, meta_message_id, direction, message_type, message_body, message_status, sent_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'OUTBOUND', ?, ?, 'sent', NOW(), NOW(), NOW())`,
      [Number(businessId), conversationId, contactId, whatsappAccountId, metaMsgId, messageType, messageBody]
    );
    await executeQuery(
      `UPDATE whatsapp_conversations SET last_message_id = ?, last_message_text = ?, last_message_at = NOW() WHERE id = ?`,
      [res.insertId, messageBody, conversationId]
    );
    emitToTenant(Number(businessId), 'inbox:new_message', {
      conversation: { id: conversationId, last_message_text: messageBody },
      message: { id: res.insertId, conversation_id: conversationId, direction: 'OUTBOUND', message_type: messageType, message_body: messageBody, message_status: 'sent', created_at: new Date() }
    });
  }
}

async function sendStepMessage({ client, businessId, conversationId, contactId, whatsappAccountId, recipientPhone, step, vars }) {
  const bodyText = substituteVars(step.message, vars);
  let metaResult;
  let messageType = 'text';

  if (['interactive_buttons', 'product_library'].includes(step.type) && Array.isArray(step.buttons) && step.buttons.length > 0) {
    messageType = 'interactive';
    metaResult = await client.sendInteractiveButtonsMessage({
      recipientPhone,
      bodyText,
      buttons: step.buttons
    });
  } else if (step.type === 'list' && Array.isArray(step.listRows) && step.listRows.length > 0) {
    messageType = 'interactive';
    metaResult = await client.sendInteractiveListMessage({
      recipientPhone,
      bodyText,
      buttonLabel: step.listButtonLabel || 'View Options',
      rows: step.listRows
    });
  } else if (['image', 'video', 'document'].includes(step.type) && step.mediaUrl) {
    messageType = step.type;
    metaResult = await client.sendMediaMessage({
      recipientPhone,
      mediaType: step.type,
      mediaUrl: step.mediaUrl,
      caption: bodyText
    });
  } else {
    metaResult = await client.sendTextMessage({ recipientPhone, textBody: bodyText });
  }

  await persistOutboundAutomationMessage({
    businessId,
    conversationId,
    contactId,
    whatsappAccountId,
    recipientPhone,
    messageBody: bodyText,
    messageType,
    metaResult
  });
}

async function createCallbackLead({ businessId, automationId, sessionId, whatsappAccountId, conversationId, contactId, customerName, customerPhone, assignedUserId }) {
  if (isUsingFallback()) {
    const store = getMemoryStore();
    if (!store.automation_callbacks) store.automation_callbacks = [];
    const exists = store.automation_callbacks.find(c => Number(c.session_id) === Number(sessionId));
    if (exists) return exists;
    const cb = {
      id: store.automation_callbacks.length + 1,
      business_id: Number(businessId),
      automation_id: Number(automationId),
      session_id: Number(sessionId),
      whatsapp_account_id: whatsappAccountId,
      conversation_id: conversationId,
      contact_id: contactId,
      customer_name: customerName || customerPhone,
      customer_phone: customerPhone,
      status: 'pending',
      assigned_user_id: assignedUserId || null,
      requested_at: new Date().toISOString()
    };
    store.automation_callbacks.push(cb);
    const auto = (store.automations || []).find(a => Number(a.id) === Number(automationId));
    if (auto) auto.total_callbacks = (auto.total_callbacks || 0) + 1;
    saveMemoryStore();
    return cb;
  }

  const ins = await executeQuery(
    `INSERT IGNORE INTO automation_callbacks
     (business_id, automation_id, session_id, whatsapp_account_id, conversation_id, contact_id, customer_name, customer_phone, status, assigned_user_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
    [Number(businessId), Number(automationId), Number(sessionId), whatsappAccountId || null, conversationId || null, contactId || null, customerName || customerPhone, customerPhone, assignedUserId || null]
  );

  if (ins.affectedRows > 0) {
    await executeQuery('UPDATE automations SET total_callbacks = total_callbacks + 1 WHERE id = ? AND business_id = ?', [Number(automationId), Number(businessId)]);
    if (contactId) {
      await executeQuery(
        `UPDATE contacts SET tags = JSON_ARRAY('callback_requested', 'automation_lead') WHERE id = ? AND business_id = ?`,
        [contactId, Number(businessId)]
      ).catch(() => {});
    }
  }
}

async function performHandover({ client, businessId, session, fallback, conversationId, contactId, whatsappAccountId, recipientPhone, vars }) {
  const handoverText = substituteVars(fallback.handoverMessage || DEFAULT_FALLBACK_CONFIG.handoverMessage, vars);
  const assignUserId = fallback.assignToType === 'agent' && fallback.assignToUserId ? Number(fallback.assignToUserId) : null;

  const metaRes = await client.sendTextMessage({ recipientPhone, textBody: handoverText });
  await persistOutboundAutomationMessage({
    businessId,
    conversationId,
    contactId,
    whatsappAccountId,
    recipientPhone,
    messageBody: handoverText,
    metaResult: metaRes
  });

  if (isUsingFallback()) {
    session.status = 'handed_over';
    session.assigned_user_id = assignUserId;
    session.completed_at = new Date().toISOString();
    saveMemoryStore();
    return;
  }

  await executeQuery(
    `UPDATE automation_sessions SET status = 'handed_over', assigned_user_id = ?, completed_at = NOW() WHERE id = ?`,
    [assignUserId, session.id]
  );
  if (conversationId && assignUserId) {
    await executeQuery(
      `UPDATE whatsapp_conversations SET assigned_user_id = ? WHERE id = ? AND business_id = ?`,
      [assignUserId, conversationId, Number(businessId)]
    );
  }
}

async function findActiveSession(businessId, customerPhone) {
  if (isUsingFallback()) {
    const store = getMemoryStore();
    return (store.automation_sessions || []).find(
      s => Number(s.business_id) === Number(businessId) && s.customer_phone === customerPhone && s.status === 'active'
    ) || null;
  }
  const rows = await executeQuery(
    `SELECT * FROM automation_sessions WHERE business_id = ? AND customer_phone = ? AND status = 'active' ORDER BY id DESC LIMIT 1`,
    [Number(businessId), customerPhone]
  );
  return rows[0] || null;
}

async function loadVersionConfig(versionId, automationId, businessId) {
  if (isUsingFallback()) {
    const store = getMemoryStore();
    const ver = (store.automation_versions || []).find(v => Number(v.id) === Number(versionId));
    return ver ? parseJsonSafe(ver.config_json, null) : null;
  }
  const rows = await executeQuery(
    `SELECT config_json FROM automation_versions WHERE id = ? AND automation_id = ? AND business_id = ? LIMIT 1`,
    [Number(versionId), Number(automationId), Number(businessId)]
  );
  return rows[0] ? parseJsonSafe(rows[0].config_json, null) : null;
}

async function findMatchingAutomation({ businessId, whatsappAccountId, inboundText, buttonReplyId }) {
  const cleanUpper = String(inboundText || '').trim().toUpperCase();

  if (isUsingFallback()) {
    const store = getMemoryStore();
    const publishedIds = new Set(
      (store.automations || []).filter(a => Number(a.business_id) === Number(businessId) && a.status === 'published').map(a => Number(a.id))
    );
    const triggers = (store.automation_triggers || []).filter(
      t => Number(t.business_id) === Number(businessId) && t.is_active && publishedIds.has(Number(t.automation_id)) &&
           (!t.whatsapp_account_id || Number(t.whatsapp_account_id) === Number(whatsappAccountId))
    );
    let matched = null;
    if (buttonReplyId) {
      matched = triggers.find(t => t.trigger_type === 'campaign_button' && (t.button_id === buttonReplyId || t.button_title === inboundText));
    }
    if (!matched && cleanUpper) {
      matched = triggers.find(t => t.trigger_type === 'keyword' && t.keyword === cleanUpper);
    }
    if (!matched) return null;
    return (store.automations || []).find(a => Number(a.id) === Number(matched.automation_id)) || null;
  }

  let matchedTrigger = null;
  if (buttonReplyId) {
    const btnRows = await executeQuery(
      `SELECT t.automation_id FROM automation_triggers t
       JOIN automations a ON a.id = t.automation_id
       WHERE t.business_id = ? AND a.status = 'published' AND t.is_active = 1 AND t.trigger_type = 'campaign_button'
         AND (t.button_id = ? OR t.button_title = ?)
         AND (t.whatsapp_account_id IS NULL OR t.whatsapp_account_id = ?)
       LIMIT 1`,
      [Number(businessId), buttonReplyId, inboundText || '', whatsappAccountId || 0]
    );
    matchedTrigger = btnRows[0] || null;
  }

  if (!matchedTrigger && cleanUpper) {
    const kwRows = await executeQuery(
      `SELECT t.automation_id FROM automation_triggers t
       JOIN automations a ON a.id = t.automation_id
       WHERE t.business_id = ? AND a.status = 'published' AND t.is_active = 1 AND t.trigger_type = 'keyword'
         AND t.keyword = ?
         AND (t.whatsapp_account_id IS NULL OR t.whatsapp_account_id = ?)
       LIMIT 1`,
      [Number(businessId), cleanUpper, whatsappAccountId || 0]
    );
    matchedTrigger = kwRows[0] || null;
  }

  if (!matchedTrigger) return null;
  const autoRows = await executeQuery('SELECT * FROM automations WHERE id = ? AND business_id = ? LIMIT 1', [matchedTrigger.automation_id, Number(businessId)]);
  return autoRows[0] || null;
}

/**
 * Main entry point called by WhatsApp webhook on inbound customer message
 * Returns { handled: boolean, sessionId?: number, action?: string }
 */
export async function startAutomationById({
  businessId,
  automationId,
  whatsappAccountId,
  conversationId,
  contactId,
  customerPhone,
  customerName = ''
}) {
  const numBiz = Number(businessId);
  const numAutoId = Number(automationId);
  if (!numBiz || !numAutoId || isUsingFallback()) return { started: false };

  const rows = await executeQuery(
    `SELECT * FROM automations WHERE id = ? AND business_id = ? AND status = 'published' AND published_version_id IS NOT NULL LIMIT 1`,
    [numAutoId, numBiz]
  );
  const automation = rows?.[0];
  if (!automation) return { started: false, reason: 'Automation not published or not found' };

  const config = await loadVersionConfig(automation.published_version_id, automation.id, numBiz);
  const steps = config?.steps || [];
  if (steps.length === 0) return { started: false, reason: 'Automation has no steps' };

  const firstStep = steps[0];
  const baseVars = { name: customerName || 'there', phone: customerPhone };
  const client = await getMetaClientForBusiness(numBiz, whatsappAccountId);

  // Close any previous active session for this phone so the new flow takes priority
  await executeQuery(
    `UPDATE automation_sessions SET status = 'completed', completed_at = NOW() WHERE business_id = ? AND customer_phone = ? AND status = 'active'`,
    [numBiz, customerPhone]
  ).catch(() => {});

  const status = firstStep.nextAction === 'end' && (!firstStep.buttons || firstStep.buttons.length === 0) ? 'completed' : 'active';
  const ins = await executeQuery(
    `INSERT INTO automation_sessions
     (business_id, automation_id, version_id, whatsapp_account_id, conversation_id, contact_id, customer_phone, current_step_id, status, collected_data_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [numBiz, automation.id, automation.published_version_id, whatsappAccountId, conversationId, contactId, customerPhone, firstStep.id, status, JSON.stringify(baseVars)]
  );
  await executeQuery('UPDATE automations SET total_conversations = total_conversations + 1 WHERE id = ? AND business_id = ?', [automation.id, numBiz]);

  await sendStepMessage({
    client,
    businessId: numBiz,
    conversationId,
    contactId,
    whatsappAccountId,
    recipientPhone: customerPhone,
    step: firstStep,
    vars: baseVars
  });

  return { started: true, sessionId: ins.insertId, automationId: automation.id };
}

export async function processInboundAutomation({
  businessId,
  whatsappAccountId,
  conversationId,
  contactId,
  customerPhone,
  customerName = '',
  inboundText = '',
  msgType = 'text',
  buttonReplyId = null,
  buttonReplyTitle = null
}) {
  const numBiz = Number(businessId);
  const cleanUpper = String(inboundText || '').trim().toUpperCase();

  // Check active session first (Existing Session Priority)
  let session = await findActiveSession(numBiz, customerPhone);

  // Explicit STOP / unsubscribe always stops active session immediately
  if (RESERVED_KEYWORDS.includes(cleanUpper)) {
    if (session) {
      if (isUsingFallback()) {
        session.status = 'stopped';
        session.completed_at = new Date().toISOString();
        saveMemoryStore();
      } else {
        await executeQuery(`UPDATE automation_sessions SET status = 'stopped', completed_at = NOW() WHERE id = ?`, [session.id]);
      }
      return { handled: true, sessionId: session.id, action: 'stopped_by_opt_out' };
    }
    return { handled: false };
  }

  const client = await getMetaClientForBusiness(numBiz, whatsappAccountId);
  const baseVars = { name: customerName || 'there', phone: customerPhone };

  // CASE A: No active session -> Check matching published trigger
  if (!session) {
    const automation = await findMatchingAutomation({
      businessId: numBiz,
      whatsappAccountId,
      inboundText,
      buttonReplyId
    });
    if (!automation || !automation.published_version_id) {
      return { handled: false };
    }

    const config = await loadVersionConfig(automation.published_version_id, automation.id, numBiz);
    const steps = config?.steps || [];
    if (steps.length === 0) return { handled: false };

    const firstStep = steps[0];
    let newSessionId;

    if (isUsingFallback()) {
      const store = getMemoryStore();
      if (!store.automation_sessions) store.automation_sessions = [];
      newSessionId = store.automation_sessions.length + 1;
      session = {
        id: newSessionId,
        business_id: numBiz,
        automation_id: automation.id,
        version_id: automation.published_version_id,
        whatsapp_account_id: whatsappAccountId,
        conversation_id: conversationId,
        contact_id: contactId,
        customer_phone: customerPhone,
        current_step_id: firstStep.id,
        status: firstStep.nextAction === 'end' && (!firstStep.buttons || firstStep.buttons.length === 0) ? 'completed' : 'active',
        unexpected_reply_count: 0,
        collected_data_json: baseVars,
        callback_requested: 0,
        started_at: new Date().toISOString()
      };
      store.automation_sessions.push(session);
      automation.total_conversations = (automation.total_conversations || 0) + 1;
      saveMemoryStore();
    } else {
      const status = firstStep.nextAction === 'end' && (!firstStep.buttons || firstStep.buttons.length === 0) ? 'completed' : 'active';
      const ins = await executeQuery(
        `INSERT INTO automation_sessions
         (business_id, automation_id, version_id, whatsapp_account_id, conversation_id, contact_id, customer_phone, current_step_id, status, collected_data_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [numBiz, automation.id, automation.published_version_id, whatsappAccountId, conversationId, contactId, customerPhone, firstStep.id, status, JSON.stringify(baseVars)]
      );
      newSessionId = ins.insertId;
      await executeQuery('UPDATE automations SET total_conversations = total_conversations + 1 WHERE id = ? AND business_id = ?', [automation.id, numBiz]);
    }

    await sendStepMessage({
      client,
      businessId: numBiz,
      conversationId,
      contactId,
      whatsappAccountId,
      recipientPhone: customerPhone,
      step: firstStep,
      vars: baseVars
    });

    return { handled: true, sessionId: newSessionId, action: 'started' };
  }

  // CASE B: Active session exists -> Process response against current step
  const config = await loadVersionConfig(session.version_id, session.automation_id, numBiz);
  if (!config) return { handled: false };

  const steps = config.steps || [];
  const fallback = { ...DEFAULT_FALLBACK_CONFIG, ...(config.fallback || {}) };
  const collected = parseJsonSafe(session.collected_data_json, { ...baseVars });
  const currentIdx = steps.findIndex(s => s.id === session.current_step_id);
  const currentStep = currentIdx >= 0 ? steps[currentIdx] : steps[0];

  // Handle callback confirmation buttons (`__cb_yes` / `__cb_no`)
  if (buttonReplyId === '__cb_yes' || inboundText.trim().toLowerCase() === fallback.yesButtonText.toLowerCase()) {
    await createCallbackLead({
      businessId: numBiz,
      automationId: session.automation_id,
      sessionId: session.id,
      whatsappAccountId,
      conversationId,
      contactId,
      customerName: collected.name || customerName,
      customerPhone,
      assignedUserId: fallback.assignToUserId
    });
    const yesMsg = substituteVars(fallback.messageAfterYes, collected);
    const metaRes = await client.sendTextMessage({ recipientPhone: customerPhone, textBody: yesMsg });
    await persistOutboundAutomationMessage({ businessId: numBiz, conversationId, contactId, whatsappAccountId, recipientPhone: customerPhone, messageBody: yesMsg, metaResult: metaRes });
    if (isUsingFallback()) {
      session.callback_requested = 1;
      session.status = 'completed';
      saveMemoryStore();
    } else {
      await executeQuery(`UPDATE automation_sessions SET callback_requested = 1, status = 'completed', completed_at = NOW() WHERE id = ?`, [session.id]);
    }
    return { handled: true, sessionId: session.id, action: 'callback_requested' };
  }

  if (buttonReplyId === '__cb_no' || inboundText.trim().toLowerCase() === fallback.noButtonText.toLowerCase()) {
    const noMsg = substituteVars(fallback.messageAfterNo, collected);
    const metaRes = await client.sendTextMessage({ recipientPhone: customerPhone, textBody: noMsg });
    await persistOutboundAutomationMessage({ businessId: numBiz, conversationId, contactId, whatsappAccountId, recipientPhone: customerPhone, messageBody: noMsg, metaResult: metaRes });
    if (isUsingFallback()) {
      session.status = 'completed';
      saveMemoryStore();
    } else {
      await executeQuery(`UPDATE automation_sessions SET status = 'completed', completed_at = NOW() WHERE id = ?`, [session.id]);
    }
    return { handled: true, sessionId: session.id, action: 'callback_declined' };
  }

  // Determine next action from button match or question input
  let chosenAction = null;
  let chosenNextStepId = null;

  const buttons = Array.isArray(currentStep?.buttons) ? currentStep.buttons : [];
  if (buttons.length > 0) {
    const matchedBtn = buttons.find(
      b => (buttonReplyId && b.id === buttonReplyId) ||
           (buttonReplyTitle && b.title.toLowerCase() === buttonReplyTitle.toLowerCase()) ||
           (inboundText && b.title.toLowerCase() === inboundText.trim().toLowerCase())
    );
    if (matchedBtn) {
      chosenAction = matchedBtn.nextAction;
      chosenNextStepId = matchedBtn.nextStepId;
    } else {
      // Unexpected reply when button was expected!
      const nextUnexpected = Number(session.unexpected_reply_count || 0) + 1;
      if (nextUnexpected >= Number(fallback.unexpectedReplyLimit || 2)) {
        await performHandover({ client, businessId: numBiz, session, fallback, conversationId, contactId, whatsappAccountId, recipientPhone: customerPhone, vars: collected });
        return { handled: true, sessionId: session.id, action: 'handed_over_limit_reached' };
      }

      if (isUsingFallback()) {
        session.unexpected_reply_count = nextUnexpected;
        saveMemoryStore();
      } else {
        await executeQuery(`UPDATE automation_sessions SET unexpected_reply_count = ? WHERE id = ?`, [nextUnexpected, session.id]);
      }

      if (fallback.askCallbackOnUnexpected) {
        const qText = [fallback.lineBeforeQuestion, fallback.fallbackQuestion].filter(Boolean).join('\n');
        const metaRes = await client.sendInteractiveButtonsMessage({
          recipientPhone: customerPhone,
          bodyText: qText,
          buttons: [
            { id: '__cb_yes', title: fallback.yesButtonText },
            { id: '__cb_no', title: fallback.noButtonText }
          ]
        });
        await persistOutboundAutomationMessage({ businessId: numBiz, conversationId, contactId, whatsappAccountId, recipientPhone: customerPhone, messageBody: qText, messageType: 'interactive', metaResult: metaRes });
        return { handled: true, sessionId: session.id, action: 'fallback_callback_prompt' };
      }
      return { handled: false };
    }
  } else if (currentStep?.type === 'question') {
    if (msgType !== 'text' || !inboundText.trim()) {
      const nextUnexpected = Number(session.unexpected_reply_count || 0) + 1;
      if (nextUnexpected >= Number(fallback.unexpectedReplyLimit || 2)) {
        await performHandover({ client, businessId: numBiz, session, fallback, conversationId, contactId, whatsappAccountId, recipientPhone: customerPhone, vars: collected });
        return { handled: true, sessionId: session.id, action: 'handed_over_limit_reached' };
      }
      return { handled: true, sessionId: session.id, action: 'unexpected_media_ignored' };
    }
    const varKey = currentStep.variableName || `answer_${currentStep.id}`;
    collected[varKey] = inboundText.trim();
    chosenAction = currentStep.nextAction || 'next_step';
    chosenNextStepId = currentStep.nextStepId;
  } else {
    chosenAction = currentStep?.nextAction || 'end';
    chosenNextStepId = currentStep?.nextStepId;
  }

  // Execute chosenAction
  if (chosenAction === 'request_callback') {
    await createCallbackLead({
      businessId: numBiz,
      automationId: session.automation_id,
      sessionId: session.id,
      whatsappAccountId,
      conversationId,
      contactId,
      customerName: collected.name || customerName,
      customerPhone,
      assignedUserId: fallback.assignToUserId
    });
    const yesMsg = substituteVars(fallback.messageAfterYes, collected);
    const metaRes = await client.sendTextMessage({ recipientPhone: customerPhone, textBody: yesMsg });
    await persistOutboundAutomationMessage({ businessId: numBiz, conversationId, contactId, whatsappAccountId, recipientPhone: customerPhone, messageBody: yesMsg, metaResult: metaRes });
    if (isUsingFallback()) {
      session.callback_requested = 1;
      session.status = 'completed';
      saveMemoryStore();
    } else {
      await executeQuery(`UPDATE automation_sessions SET callback_requested = 1, status = 'completed', completed_at = NOW(), collected_data_json = ? WHERE id = ?`, [JSON.stringify(collected), session.id]);
    }
    return { handled: true, sessionId: session.id, action: 'callback_requested' };
  }

  if (chosenAction === 'handoff') {
    await performHandover({ client, businessId: numBiz, session, fallback, conversationId, contactId, whatsappAccountId, recipientPhone: customerPhone, vars: collected });
    return { handled: true, sessionId: session.id, action: 'handed_over' };
  }

  if (chosenAction === 'create_lead') {
    if (!isUsingFallback() && contactId) {
      await executeQuery(
        `UPDATE contacts SET first_name = COALESCE(NULLIF(?, ''), first_name), tags = JSON_ARRAY('qualified_lead', 'automation') WHERE id = ? AND business_id = ?`,
        [collected.name || '', contactId, numBiz]
      ).catch(() => {});
    }
    const doneText = substituteVars('Thank you {{name}}! Your details have been shared with our team.', collected);
    const metaRes = await client.sendTextMessage({ recipientPhone: customerPhone, textBody: doneText });
    await persistOutboundAutomationMessage({ businessId: numBiz, conversationId, contactId, whatsappAccountId, recipientPhone: customerPhone, messageBody: doneText, metaResult: metaRes });
    if (isUsingFallback()) {
      session.status = 'completed';
      session.collected_data_json = collected;
      saveMemoryStore();
    } else {
      await executeQuery(`UPDATE automation_sessions SET status = 'completed', completed_at = NOW(), collected_data_json = ? WHERE id = ?`, [JSON.stringify(collected), session.id]);
    }
    return { handled: true, sessionId: session.id, action: 'lead_created' };
  }

  let nextStep = null;
  if (chosenAction === 'go_to_step' && chosenNextStepId) {
    nextStep = steps.find(s => s.id === chosenNextStepId) || null;
  } else if (chosenAction === 'next_step' && currentIdx >= 0 && steps[currentIdx + 1]) {
    nextStep = steps[currentIdx + 1];
  }

  if (nextStep) {
    await sendStepMessage({
      client,
      businessId: numBiz,
      conversationId,
      contactId,
      whatsappAccountId,
      recipientPhone: customerPhone,
      step: nextStep,
      vars: collected
    });
    const isTerminal = nextStep.nextAction === 'end' && (!nextStep.buttons || nextStep.buttons.length === 0) && nextStep.type !== 'question';
    if (isUsingFallback()) {
      session.current_step_id = nextStep.id;
      session.collected_data_json = collected;
      if (isTerminal) session.status = 'completed';
      saveMemoryStore();
    } else {
      await executeQuery(
        `UPDATE automation_sessions SET current_step_id = ?, collected_data_json = ?, status = ? WHERE id = ?`,
        [nextStep.id, JSON.stringify(collected), isTerminal ? 'completed' : 'active', session.id]
      );
    }
    return { handled: true, sessionId: session.id, action: 'advanced_step', stepId: nextStep.id };
  }

  // End conversation
  if (isUsingFallback()) {
    session.status = 'completed';
    session.collected_data_json = collected;
    saveMemoryStore();
  } else {
    await executeQuery(`UPDATE automation_sessions SET status = 'completed', completed_at = NOW(), collected_data_json = ? WHERE id = ?`, [JSON.stringify(collected), session.id]);
  }
  return { handled: true, sessionId: session.id, action: 'completed' };
}

export default {
  processInboundAutomation
};
