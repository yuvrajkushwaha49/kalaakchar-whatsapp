import { test, describe, beforeEach, mock } from 'node:test';
import assert from 'node:assert';
import mysql from 'mysql2/promise';
import nodemailer from 'nodemailer';

// Stubs replace MySQL and SMTP, so nothing real is contacted.
mock.method(mysql, 'createPool', () => ({
  execute: async (sql) => (sql.startsWith('SELECT')
    ? [[{ id: 1, name: '<b>Rahul</b>', email: 'user@example.com' }]]
    : [{ insertId: 1 }])
}));
const sent = [];
let options;
let failure = null;
mock.method(nodemailer, 'createTransport', (config) => {
  options = config;
  return {
    sendMail: async (mail) => {
      if (failure) throw failure;
      sent.push(mail);
      return { messageId: 'test-id' };
    }
  };
});

const { requestPasswordResetOtp } = await import('../src/modules/auth/auth.service.js');
const request = () => requestPasswordResetOtp({ email: 'user@example.com' });

describe('Password reset email', () => {
  beforeEach(() => {
    sent.length = 0;
    failure = null;
    for (const key of ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM_NAME']) delete process.env[key];
  });

  test('without a mailbox, development returns the OTP', async () => {
    process.env.NODE_ENV = 'development';
    assert.match((await request()).devOtp, /^\d{6}$/);
  });

  test('without a mailbox, production fails and does not expose the OTP', async () => {
    process.env.NODE_ENV = 'production';
    await assert.rejects(request(), { statusCode: 503, code: 'EMAIL_NOT_CONFIGURED' });
  });

  test('sends through Hostinger from the mailbox itself, without returning the OTP', async () => {
    process.env.NODE_ENV = 'development';
    process.env.SMTP_USER = 'support@example.com';
    process.env.SMTP_PASS = 'secret#1';
    const result = await request();
    assert.strictEqual(result.devOtp, undefined);
    assert.deepStrictEqual([options.host, options.port, options.secure], ['smtp.hostinger.com', 465, true]);
    assert.deepStrictEqual(sent[0].from, { name: 'Pragati AI', address: 'support@example.com' });
    assert.ok(!sent[0].html.includes('<b>Rahul'));
    assert.ok(!sent[0].html.includes('CampaignFlow'));
  });

  test('an SMTP failure is reported and never exposes the OTP', async () => {
    process.env.NODE_ENV = 'production';
    process.env.SMTP_USER = 'support@example.com';
    process.env.SMTP_PASS = 'secret#1';
    failure = Object.assign(new Error('bad login'), { code: 'EAUTH' });
    await assert.rejects(request(), (err) => {
      assert.strictEqual(err.code, 'EMAIL_SEND_FAILED');
      assert.doesNotMatch(err.message, /\d{6}/);
      return true;
    });
  });
});
