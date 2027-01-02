// The database pool and Meta are stubbed, so nothing real is read or sent.
process.env.NODE_ENV = 'development';
process.env.DATABASE_HOST = '127.0.0.1';
process.env.DATABASE_PORT = '1';
process.env.CAMPAIGN_PACING_MS = '0';

import test, { beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import mysql from 'mysql2/promise';

const IMAGE = 'https://example.com/a.jpeg';
const template = {
  id: 80, name: 'uttar', language: 'en', status: 'APPROVED', parameter_format: 'POSITIONAL',
  components: [
    { type: 'HEADER', format: 'IMAGE' },
    { type: 'BODY', text: 'Hello *{{1}}* Ji!' },
    { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'Visit', url: 'https://example.com/' }] }
  ]
};
const noImage = { 1: 'contact.name', var_1: 'contact.name', sender_account_ids: [4] };
const withImage = { ...noImage, __header_media_url: IMAGE, __header_media_type: 'IMAGE', __header_media_filename: 'a.jpeg' };
const expected = [
  { type: 'header', parameters: [{ type: 'image', image: { link: IMAGE } }] },
  { type: 'body', parameters: [{ type: 'text', text: 'Yuvi' }] }
];

let source;
let queries;
let pending;
mock.method(mysql, 'createPool', () => ({
  execute: async (sql, params) => {
    queries.push({ sql, params });
    if (/FROM templates/.test(sql)) return [[template]];
    if (/SELECT \* FROM whatsapp_accounts/.test(sql)) {
      return [[{ id: 4, business_id: 5, status: 'connected', phone_number: '+910000000000', phone_number_id: '1', waba_id: '2', access_token_encrypted: 'token' }]];
    }
    if (/SELECT \* FROM campaigns/.test(sql)) return [[source]];
    if (/SELECT status FROM campaigns/.test(sql)) return [[{ status: 'running' }]];
    if (/SELECT cr\.id/.test(sql)) return [pending.splice(0)];
    if (/SELECT contact_id, phone/.test(sql)) return [[{ contact_id: 9, phone: '+910000000001' }]];
    if (/^\s*(INSERT|UPDATE)/.test(sql)) return [{ insertId: 84, affectedRows: 1 }];
    return [[]];
  }
}));

const { processCampaignBatch } = await import('../src/services/campaignBatchDispatcher.js');
const { resendCampaign, createCampaign } = await import('../src/modules/campaigns/campaigns.service.js');
const { buildTemplateComponents } = await import('../src/modules/whatsapp/templateComponents.js');

const campaign = (variable_mappings) => ({
  id: 83, business_id: 5, template_id: 80, whatsapp_account_id: 4, name: 'asd', total_recipients: 1, variable_mappings
});
let post;
beforeEach(() => {
  queries = [];
  pending = [{ id: 1, contact_id: 9, phone: '+910000000001', is_opted_in: 1, contact_status: 'active', contact_name: 'Yuvi' }];
  post?.mock.restore();
  post = mock.method(axios, 'post', async () => ({ data: { messages: [{ id: 'wamid.1' }] } }));
});

test('a campaign sends the same payload as Inbox', async () => {
  const res = await processCampaignBatch(campaign(JSON.stringify(withImage)));
  assert.equal(res.sent, 1);
  const body = post.mock.calls[0].arguments[1];
  assert.deepEqual(body.template, { name: 'uttar', language: { code: 'en' }, components: expected });
  const inbox = buildTemplateComponents({
    template, defaultName: 'Yuvi', allowUndeclaredVariables: true,
    variableMappings: { 1: 'Yuvi', __header_media_url: IMAGE, __header_media_type: 'IMAGE' }
  });
  assert.deepEqual(inbox, expected);
});

test('a campaign without its header image stops with a clear reason', async () => {
  const res = await processCampaignBatch(campaign(noImage));
  assert.equal(res.status, 'failed');
  assert.match(res.reason, /needs a header IMAGE/);
  assert.equal(post.mock.callCount(), 0);
});

test('create and resend refuse a missing image', async () => {
  source = campaign(noImage);
  const refused = { statusCode: 400, message: /needs a header IMAGE/ };
  await assert.rejects(createCampaign(5, { name: 'x', templateId: 80, whatsappAccountId: 4, variableMappings: noImage }), refused);
  await assert.rejects(resendCampaign(5, 83), refused);
  assert.ok(!queries.some(q => /^\s*(INSERT|UPDATE)/.test(q.sql)));
});

test('resend saves the image chosen in the resend window', async () => {
  source = campaign(noImage);
  await resendCampaign(5, 83, { headerMedia: { url: IMAGE, type: 'IMAGE', filename: 'a.jpeg' } });
  const insert = queries.find(q => /INSERT INTO campaigns/.test(q.sql));
  assert.deepEqual(JSON.parse(insert.params.at(-1)), withImage);

  await resendCampaign(5, 83, { mode: 'existing', headerMedia: { url: IMAGE, type: 'IMAGE', filename: 'a.jpeg' } });
  const update = queries.find(q => /UPDATE campaigns SET status = "running".*variable_mappings/.test(q.sql));
  assert.deepEqual(JSON.parse(update.params[0]), withImage);
});
