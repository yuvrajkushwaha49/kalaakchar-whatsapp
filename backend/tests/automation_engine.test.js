import test from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
process.env.USE_MOCK_DB = 'true';

import { executeQuery } from '../src/database/db.js';
import {
  createAutomation,
  getAutomationById,
  updateAutomation,
  publishAutomation,
  pauseAutomation,
  duplicateAutomation,
  getAutomationResults,
  getAutomationVersions,
  listCallbacks
} from '../src/modules/automations/automations.service.js';
import { validateAutomationConfig } from '../src/modules/automations/automationValidation.service.js';
import { processInboundAutomation } from '../src/modules/automations/automationEngine.service.js';

await executeQuery('SELECT 1').catch(() => {});

test('1. Create blank & product_enquiry automations + multi-tenant isolation', async () => {
  const blank = await createAutomation(1, 10, { name: 'Blank Flow', templateType: 'blank' });
  const enquiry = await createAutomation(1, 10, { name: 'Product Enquiry Flow', templateType: 'product_enquiry' });

  assert.equal(blank.status, 'draft');
  assert.equal(enquiry.draft_config.steps.length, 2);

  // Tenant 2 cannot access Tenant 1 automation
  const crossTenant = await getAutomationById(2, enquiry.id);
  assert.equal(crossTenant, null);
});

test('2. Validation blocks reserved STOP keyword & passes valid Product Enquiry', async () => {
  const bad = validateAutomationConfig({
    triggers: { keywords: ['STOP'], campaignButtons: [] },
    steps: [{ id: 's1', name: 'S1', type: 'text', message: 'Hi', nextAction: 'end', buttons: [] }]
  });
  assert.equal(bad.valid, false);

  const enquiry = await createAutomation(11, 10, { name: 'Valid Enquiry', templateType: 'product_enquiry' });
  const good = validateAutomationConfig(enquiry.draft_config);
  assert.equal(good.valid, true);
});

test('3. End-to-end execution: Keyword -> Interactive Button -> Unexpected Reply -> Idempotent Callback Lead', async () => {
  const auto = await createAutomation(22, 1, { name: 'E2E Enquiry', templateType: 'product_enquiry' });
  const pub = await publishAutomation(22, 1, auto.id);
  assert.equal(pub.automation.status, 'published');
  assert.equal(pub.version.version_number, 1);

  // Step 1: Customer sends keyword "product"
  const startRes = await processInboundAutomation({
    businessId: 22,
    whatsappAccountId: 1,
    conversationId: 101,
    contactId: 201,
    customerPhone: '+919800000001',
    customerName: 'Aarav',
    inboundText: 'product'
  });
  assert.equal(startRes.handled, true);
  assert.equal(startRes.action, 'started');

  // Step 2: Customer taps button "Pricing & Plans" (btn_pricing -> go_to_step step_2)
  const btnRes = await processInboundAutomation({
    businessId: 22,
    whatsappAccountId: 1,
    conversationId: 101,
    contactId: 201,
    customerPhone: '+919800000001',
    customerName: 'Aarav',
    inboundText: 'Pricing & Plans',
    buttonReplyId: 'btn_pricing',
    buttonReplyTitle: 'Pricing & Plans'
  });
  assert.equal(btnRes.handled, true);
  assert.equal(btnRes.action, 'advanced_step');
  assert.equal(btnRes.stepId, 'step_2');

  // Step 3: Unexpected reply triggers fallback callback prompt
  const unexpRes = await processInboundAutomation({
    businessId: 22,
    whatsappAccountId: 1,
    conversationId: 101,
    contactId: 201,
    customerPhone: '+919800000001',
    customerName: 'Aarav',
    inboundText: 'random text here'
  });
  assert.equal(unexpRes.handled, true);
  assert.equal(unexpRes.action, 'fallback_callback_prompt');

  // Step 4: Customer clicks "Yes, call me" -> creates callback lead
  const cbRes = await processInboundAutomation({
    businessId: 22,
    whatsappAccountId: 1,
    conversationId: 101,
    contactId: 201,
    customerPhone: '+919800000001',
    customerName: 'Aarav',
    inboundText: 'Yes, call me',
    buttonReplyId: '__cb_yes'
  });
  assert.equal(cbRes.handled, true);
  assert.equal(cbRes.action, 'callback_requested');

  const callbacks = await listCallbacks(22);
  assert.equal(callbacks.length, 1);
  assert.equal(callbacks[0].customer_phone, '+919800000001');

  const stats = await getAutomationResults(22, auto.id);
  assert.equal(stats.totalConversations, 1);
  assert.equal(stats.callbackRequests, 1);
});

test('4. Unexpected reply limit triggers human handover + Pause & Duplicate + Versioning', async () => {
  const auto = await createAutomation(33, 1, { name: 'Handover Flow', templateType: 'product_enquiry' });
  await updateAutomation(33, auto.id, {
    draft_config: {
      ...auto.draft_config,
      fallback: { ...auto.draft_config.fallback, unexpectedReplyLimit: 1 }
    }
  });
  await publishAutomation(33, 1, auto.id);

  await processInboundAutomation({
    businessId: 33,
    whatsappAccountId: 1,
    conversationId: 301,
    contactId: 401,
    customerPhone: '+919800000002',
    inboundText: 'enquiry'
  });

  const handover = await processInboundAutomation({
    businessId: 33,
    whatsappAccountId: 1,
    conversationId: 301,
    contactId: 401,
    customerPhone: '+919800000002',
    inboundText: 'gibberish'
  });
  assert.equal(handover.action, 'handed_over_limit_reached');

  // Versioning & Duplicate & Pause
  await publishAutomation(33, 1, auto.id);
  const versions = await getAutomationVersions(33, auto.id);
  assert.equal(versions.length, 2);

  const dup = await duplicateAutomation(33, 1, auto.id);
  assert.equal(dup.status, 'draft');

  const paused = await pauseAutomation(33, auto.id);
  assert.equal(paused.status, 'paused');
});
