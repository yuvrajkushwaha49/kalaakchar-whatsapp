import { test, describe, before, beforeEach, mock } from 'node:test';
import assert from 'node:assert';
import mysql from 'mysql2/promise';

// A stub pool replaces MySQL, so this suite never touches a real database.
const queries = [];
mock.method(mysql, 'createPool', () => ({
  execute: async (sql, params) => {
    queries.push({ sql, params });
    if (sql.includes('FROM password_resets')) return [[{ id: 7 }]];
    if (sql.startsWith('SELECT name FROM users')) return [[{ name: 'Rahul Dev' }]];
    if (sql.startsWith('INSERT')) return [{ insertId: 1 }];
    return [[]];
  }
}));

const wrote = () => queries.some(({ sql }) => /^(INSERT|UPDATE)/.test(sql.trim()));
const rejected = (message) => ({ statusCode: 400, code: 'WEAK_PASSWORD', message });

const BAD_PASSWORDS = [
  ['ab1', 'Password must be at least 8 characters.'],
  ['abcdefgh', 'Password must contain a number or symbol.'],
  ['Rahul@1234', 'Password cannot contain your name or email address.'],
  ['tester99!x', 'Password cannot contain your name or email address.']
];

describe('Password policy', () => {
  let authService;
  before(async () => {
    process.env.JWT_SECRET ||= 'test-secret';
    process.env.REFRESH_TOKEN_SECRET ||= 'test-refresh-secret';
    authService = await import('../src/modules/auth/auth.service.js');
  });
  beforeEach(() => { queries.length = 0; });

  const register = (password) => authService.register({
    businessName: 'Demo', name: 'Rahul Dev', email: 'tester@example.com', password
  });
  const reset = (newPassword) => authService.resetPasswordWithToken({
    email: 'tester@example.com', resetToken: 'token-1234567890', newPassword
  });

  for (const [password, message] of BAD_PASSWORDS) {
    test(`register rejects "${password}" without writing`, async () => {
      await assert.rejects(register(password), rejected(message));
      assert.strictEqual(wrote(), false);
    });

    test(`reset rejects "${password}" and keeps the reset session`, async () => {
      await assert.rejects(reset(password), rejected(message));
      assert.strictEqual(wrote(), false);
    });
  }

  test('register accepts a valid password', async () => {
    const result = await register('Green#4821');
    assert.ok(result.token);
  });

  test('reset accepts a valid password and updates the user', async () => {
    assert.strictEqual((await reset('Green#4821')).success, true);
    assert.ok(queries.some(({ sql }) => sql.startsWith('UPDATE users SET password_hash')));
  });
});
