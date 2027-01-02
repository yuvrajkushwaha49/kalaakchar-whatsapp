// Meta is stubbed and the database host is unreachable, so nothing real is touched.
process.env.NODE_ENV = 'development';
process.env.DATABASE_HOST = '127.0.0.1';
process.env.DATABASE_PORT = '1';
process.env.META_ACCESS_TOKEN = '';
process.env.WHATSAPP_TOKEN = '';

import test, { afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';

const { MetaCloudApiClient } = await import('../src/modules/whatsapp/metaClient.js');
const whatsappService = await import('../src/modules/whatsapp/whatsapp.service.js');

const metaError = (status, code, message = 'Authentication Error') =>
  Object.assign(new Error(`Request failed with status code ${status}`), {
    response: { status, data: { error: { message, code, type: 'OAuthException' } } }
  });

afterEach(() => {
  mock.restoreAll();
  process.env.META_ACCESS_TOKEN = '';
});

test('verify reports a refused token instead of connected', async () => {
  mock.method(axios, 'get', async () => { throw metaError(401, 190); });
  const res = await new MetaCloudApiClient('bad', '123', '456').verifyAccountConnection();
  assert.equal(res.isConnected, false);
  assert.match(res.error, /Meta rejected this access token/);
});

test('verify still reports a good token as connected', async () => {
  mock.method(axios, 'get', async () => ({ data: { id: '123' } }));
  const res = await new MetaCloudApiClient('good', '123', '456').verifyAccountConnection();
  assert.equal(res.isConnected, true);
});

test('a refused token is not saved on connect', async () => {
  mock.method(axios, 'get', async () => { throw metaError(401, 190); });
  const payload = { accessToken: 'bad', phoneNumberId: '123', wabaId: '456' };
  const refused = { code: 'META_TOKEN_REJECTED', statusCode: 400 };
  await assert.rejects(whatsappService.connectAccount(5, payload), refused);
  await assert.rejects(whatsappService.autoConnectMetaAccount(5, payload), refused);
});

test('Meta outages and rate limits do not count as a refused token', async () => {
  const client = new MetaCloudApiClient('good', '123', '456');
  for (const err of [metaError(500, 1), metaError(400, 80007), new Error('timeout')]) {
    mock.method(axios, 'get', async () => { throw err; });
    await client.assertTokenAccepted();
    mock.restoreAll();
  }
});

test('a refused send retries only with the token from .env', async () => {
  const send = () => new MetaCloudApiClient('bad', '123', '456')
    .sendTemplateMessage({ recipientPhone: '910000000000', templateName: 't' });

  const post = mock.method(axios, 'post', async () => { throw metaError(401, 190); });
  await assert.rejects(send(), /Authentication Error/);
  assert.equal(post.mock.callCount(), 1);
  mock.restoreAll();

  process.env.META_ACCESS_TOKEN = 'env-token';
  mock.method(axios, 'post', async (_u, _b, cfg) => {
    if (cfg.headers.Authorization !== 'Bearer env-token') throw metaError(401, 190);
    return { data: { messages: [{ id: 'wamid.real' }] } };
  });
  assert.equal((await send()).messages[0].id, 'wamid.real');
});
