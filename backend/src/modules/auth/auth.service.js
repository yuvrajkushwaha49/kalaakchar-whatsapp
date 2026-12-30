import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { executeQuery, isUsingFallback, getMemoryStore } from '../../database/db.js';
import { signAccessToken, signRefreshToken } from '../../utils/jwt.js';
import { assertPasswordAllowed } from '../../utils/passwordPolicy.js';
import { sendPasswordResetOtpEmail } from '../../services/emailService.js';

let emailVerificationTableReady = false;

async function ensureEmailVerificationsTable() {
  if (emailVerificationTableReady || isUsingFallback()) return;
  await executeQuery(`
    CREATE TABLE IF NOT EXISTS email_verifications (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      email VARCHAR(255) NOT NULL,
      otp VARCHAR(12) NOT NULL,
      verification_token VARCHAR(120) NULL,
      attempts INT NOT NULL DEFAULT 0,
      is_verified TINYINT(1) NOT NULL DEFAULT 0,
      expires_at DATETIME NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_email_verif (email, expires_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);
  emailVerificationTableReady = true;
}

export async function requestRegisterEmailOtp({ email, name = '' }) {
  const cleanEmail = email.trim().toLowerCase();
  await ensureEmailVerificationsTable();

  const existing = await executeQuery('SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1', [cleanEmail]);
  if (existing && existing.length > 0) {
    const error = new Error('A user with this email address already exists');
    error.statusCode = 409;
    error.code = 'EMAIL_ALREADY_EXISTS';
    throw error;
  }

  const otp = Math.floor(100000 + Math.random() * 900000).toString();
  const expiresInMinutes = 15;
  const expiresAt = new Date(Date.now() + expiresInMinutes * 60 * 1000);

  if (isUsingFallback()) {
    const store = getMemoryStore();
    if (!store.email_verifications) store.email_verifications = [];
    store.email_verifications.push({
      id: store.email_verifications.length + 1,
      email: cleanEmail,
      otp,
      verification_token: null,
      attempts: 0,
      is_verified: 0,
      expires_at: expiresAt,
      created_at: new Date()
    });
  } else {
    await executeQuery(
      'INSERT INTO email_verifications (email, otp, attempts, is_verified, expires_at) VALUES (?, ?, 0, 0, ?)',
      [cleanEmail, otp, expiresAt]
    );
  }

  const emailRes = await sendPasswordResetOtpEmail({
    to: cleanEmail,
    name: name?.trim() || 'User',
    otp,
    expiresInMinutes
  });

  return {
    email: cleanEmail,
    expiresInMinutes,
    ...(emailRes.simulated && process.env.NODE_ENV !== 'production' ? { devOtp: otp } : {})
  };
}

export async function verifyRegisterEmailOtp({ email, otp }) {
  const cleanEmail = email.trim().toLowerCase();
  const cleanOtp = String(otp).trim();
  await ensureEmailVerificationsTable();

  let record = null;
  if (isUsingFallback()) {
    const store = getMemoryStore();
    if (!store.email_verifications) store.email_verifications = [];
    const active = store.email_verifications
      .filter(r => r.email.toLowerCase() === cleanEmail && !r.is_verified && new Date(r.expires_at) > new Date())
      .sort((a, b) => b.id - a.id);
    record = active[0] || null;
  } else {
    const rows = await executeQuery(
      'SELECT * FROM email_verifications WHERE LOWER(email) = ? AND is_verified = 0 AND expires_at > NOW() ORDER BY id DESC LIMIT 1',
      [cleanEmail]
    );
    record = rows[0] || null;
  }

  if (!record) {
    const error = new Error('Verification OTP has expired or is invalid. Please request a new code.');
    error.statusCode = 400;
    error.code = 'OTP_EXPIRED';
    throw error;
  }

  if (record.attempts >= 5) {
    const error = new Error('Too many invalid attempts. Please request a new OTP.');
    error.statusCode = 429;
    error.code = 'TOO_MANY_ATTEMPTS';
    throw error;
  }

  if (record.otp !== cleanOtp) {
    if (isUsingFallback()) {
      record.attempts = (record.attempts || 0) + 1;
    } else {
      await executeQuery('UPDATE email_verifications SET attempts = attempts + 1 WHERE id = ?', [record.id]);
    }
    const remaining = Math.max(0, 5 - ((record.attempts || 0) + 1));
    const error = new Error(`Invalid OTP. ${remaining > 0 ? remaining + ' attempts remaining.' : 'Please request a new code.'}`);
    error.statusCode = 400;
    error.code = 'INVALID_OTP';
    throw error;
  }

  const verificationToken = crypto.randomUUID();
  if (isUsingFallback()) {
    record.is_verified = 1;
    record.verification_token = verificationToken;
  } else {
    await executeQuery(
      'UPDATE email_verifications SET is_verified = 1, verification_token = ? WHERE id = ?',
      [verificationToken, record.id]
    );
  }

  return {
    verified: true,
    email: cleanEmail,
    verificationToken
  };
}

export async function register({ businessName, name, email, phone = null, emailVerificationToken, password, timezone = 'UTC', skipEmailVerification = false }) {
  assertPasswordAllowed({ password, name, email });
  const cleanEmail = email.trim().toLowerCase();

  if (!skipEmailVerification) {
    await ensureEmailVerificationsTable();

    // Enforce verified email token
    let verifRecord = null;
    if (isUsingFallback()) {
      const store = getMemoryStore();
      verifRecord = (store.email_verifications || []).find(
        r => r.email.toLowerCase() === cleanEmail && r.verification_token === emailVerificationToken && r.is_verified && new Date(r.expires_at) > new Date()
      );
    } else {
      const vRows = await executeQuery(
        'SELECT * FROM email_verifications WHERE LOWER(email) = ? AND verification_token = ? AND is_verified = 1 AND expires_at > NOW() ORDER BY id DESC LIMIT 1',
        [cleanEmail, emailVerificationToken || '']
      );
      verifRecord = vRows[0] || null;
    }

    if (!verifRecord) {
      const error = new Error('Please verify your email address with OTP before creating an account.');
      error.statusCode = 400;
      error.code = 'EMAIL_NOT_VERIFIED';
      throw error;
    }
  }

  // Check if email already exists
  const existing = await executeQuery('SELECT id FROM users WHERE email = ? LIMIT 1', [email]);
  if (existing.length > 0) {
    const error = new Error('A user with this email address already exists');
    error.statusCode = 409;
    error.code = 'EMAIL_ALREADY_EXISTS';
    throw error;
  }

  const slug = businessName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') + '-' + Date.now().toString(36);
  const passwordHash = await bcrypt.hash(password, 10);

  if (isUsingFallback()) {
    const store = getMemoryStore();
    const businessId = store.businesses.length + 1;
    const business = { id: businessId, name: businessName, slug, timezone, status: 'active', created_at: new Date() };
    store.businesses.push(business);

    const userId = store.users.length + 1;
    const user = { id: userId, business_id: businessId, name, email, phone: phone ? String(phone).trim() : null, password_hash: passwordHash, role: 'owner', is_email_verified: 1, status: 'active', created_at: new Date() };
    store.users.push(user);

    // Free tier subscription
    store.subscriptions.push({ id: store.subscriptions.length + 1, business_id: businessId, plan_id: 1, status: 'active', current_period_start: new Date() });

    const token = signAccessToken({ userId: user.id, businessId: user.business_id, role: user.role });
    const refreshToken = signRefreshToken({ userId: user.id });

    return { user: { id: user.id, name: user.name, email: user.email, phone: user.phone, role: user.role }, business, token, refreshToken };
  }

  // Real MySQL execution
  const businessResult = await executeQuery(
    'INSERT INTO businesses (name, slug, timezone, status) VALUES (?, ?, ?, "active")',
    [businessName, slug, timezone]
  );
  const businessId = businessResult.insertId;

  const cleanPhone = phone ? String(phone).trim() : null;
  const userResult = await executeQuery(
    'INSERT INTO users (business_id, name, email, phone, password_hash, role, is_email_verified, status) VALUES (?, ?, ?, ?, ?, "owner", TRUE, "active")',
    [businessId, name, email, cleanPhone, passwordHash]
  );
  const userId = userResult.insertId;

  // Assign default subscription safely (preferring plan_id 1 or first available plan)
  try {
    const planRows = await executeQuery(
      'SELECT id FROM subscription_plans ORDER BY (id = 1) DESC, id ASC LIMIT 1'
    );
    if (planRows && planRows[0]?.id) {
      await executeQuery(
        'INSERT INTO subscriptions (business_id, plan_id, status, current_period_start) VALUES (?, ?, "active", NOW())',
        [businessId, planRows[0].id]
      );
    }
  } catch (_) {}

  const token = signAccessToken({ userId, businessId, role: 'owner' });
  const refreshToken = signRefreshToken({ userId });

  try {
    await executeQuery('UPDATE email_verifications SET expires_at = NOW(), verification_token = NULL WHERE id = ?', [verifRecord.id]);
  } catch (_) {}

  return {
    user: { id: userId, name, email, phone: cleanPhone, role: 'owner' },
    business: { id: businessId, name: businessName, slug, timezone },
    token,
    refreshToken
  };
}

export async function login({ email, password }) {
  const users = await executeQuery('SELECT * FROM users WHERE email = ? LIMIT 1', [email]);
  if (!users || users.length === 0) {
    const error = new Error('Invalid email or password');
    error.statusCode = 401;
    error.code = 'INVALID_CREDENTIALS';
    throw error;
  }

  const user = users[0];
  let isMatch = await bcrypt.compare(password, user.password_hash);

  // In development mock mode, permit common variations (Password123, password, admin)
  if (!isMatch && isUsingFallback()) {
    const pTrim = password.trim();
    const pLower = pTrim.toLowerCase();
    if (pTrim === 'Password123!' || pTrim === 'Password123' || pLower === 'password123!' || pLower === 'password123' || pLower === 'password' || pLower === 'admin') {
      isMatch = true;
    }
  }

  if (!isMatch) {
    const error = new Error('Invalid email or password');
    error.statusCode = 401;
    error.code = 'INVALID_CREDENTIALS';
    throw error;
  }

  if (user.status === 'suspended') {
    const error = new Error('Your account is currently suspended. Please contact support.');
    error.statusCode = 403;
    error.code = 'ACCOUNT_SUSPENDED';
    throw error;
  }

  let business = null;
  if (user.business_id) {
    const businesses = await executeQuery('SELECT * FROM businesses WHERE id = ? LIMIT 1', [user.business_id]);
    business = businesses[0] || null;
    if (business && typeof business.allowed_modules === 'string') {
      try { business.allowed_modules = JSON.parse(business.allowed_modules); } catch { business.allowed_modules = null; }
    }
    if (business && typeof business.allowed_modules === 'string') {
      try { business.allowed_modules = JSON.parse(business.allowed_modules); } catch { business.allowed_modules = null; }
    }
  }

  const token = signAccessToken({ userId: user.id, businessId: user.business_id, role: user.role });
  const refreshToken = signRefreshToken({ userId: user.id });

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      business_id: user.business_id
    },
    business,
    token,
    refreshToken
  };
}

export async function getCurrentUser(userId) {
  const users = await executeQuery(
    'SELECT id, business_id, name, email, phone, role, is_email_verified, status, created_at FROM users WHERE id = ? LIMIT 1',
    [userId]
  );
  if (!users || users.length === 0) {
    const error = new Error('User not found');
    error.statusCode = 404;
    throw error;
  }

  const user = users[0];
  let business = null;
  let subscription = null;

  if (user.business_id) {
    const businesses = await executeQuery('SELECT * FROM businesses WHERE id = ? LIMIT 1', [user.business_id]);
    business = businesses[0] || null;
    if (business && typeof business.allowed_modules === 'string') {
      try { business.allowed_modules = JSON.parse(business.allowed_modules); } catch { business.allowed_modules = null; }
    }

    const subs = await executeQuery(`
      SELECT s.*, p.name as plan_name, p.slug as plan_slug, p.max_contacts, p.max_campaigns_per_month, p.max_messages_per_month, p.features
      FROM subscriptions s
      JOIN subscription_plans p ON s.plan_id = p.id
      WHERE s.business_id = ? LIMIT 1
    `, [user.business_id]);
    subscription = subs[0] || null;
  }

  return { user, business, subscription };
}

export async function verifyUserPassword(userId, password) {
  if (!password) {
    const error = new Error('Password is required');
    error.statusCode = 400;
    throw error;
  }

  const users = await executeQuery('SELECT * FROM users WHERE id = ? LIMIT 1', [userId]);
  if (!users || users.length === 0) {
    const error = new Error('User not found');
    error.statusCode = 404;
    throw error;
  }

  const user = users[0];
  let isMatch = await bcrypt.compare(password, user.password_hash);

  if (!isMatch && isUsingFallback()) {
    const pTrim = password.trim();
    const pLower = pTrim.toLowerCase();
    if (pTrim === 'Password123!' || pTrim === 'Password123' || pLower === 'password123!' || pLower === 'password123' || pLower === 'password' || pLower === 'admin') {
      isMatch = true;
    }
  }

  if (!isMatch) {
    const error = new Error('Incorrect password. Please enter your valid account password.');
    error.statusCode = 401;
    error.code = 'INVALID_PASSWORD';
    throw error;
  }

  return { verified: true };
}

export async function requestPasswordResetOtp({ email }) {
  const cleanEmail = email.trim().toLowerCase();

  let user = null;
  if (isUsingFallback()) {
    const store = getMemoryStore();
    user = store.users.find(u => u.email.toLowerCase() === cleanEmail);
  } else {
    const users = await executeQuery('SELECT id, name, email, business_id FROM users WHERE LOWER(email) = ? LIMIT 1', [cleanEmail]);
    user = users[0] || null;
  }

  if (!user) {
    const error = new Error('No account found with this email address.');
    error.statusCode = 404;
    error.code = 'USER_NOT_FOUND';
    throw error;
  }

  const otp = Math.floor(100000 + Math.random() * 900000).toString();
  const expiresInMinutes = 10;
  const expiresAt = new Date(Date.now() + expiresInMinutes * 60 * 1000);

  if (isUsingFallback()) {
    const store = getMemoryStore();
    if (!store.password_resets) store.password_resets = [];
    store.password_resets.push({
      id: store.password_resets.length + 1,
      email: cleanEmail,
      otp,
      reset_token: null,
      attempts: 0,
      is_verified: 0,
      expires_at: expiresAt,
      created_at: new Date()
    });
  } else {
    await executeQuery(
      'INSERT INTO password_resets (email, otp, attempts, is_verified, expires_at) VALUES (?, ?, 0, 0, ?)',
      [cleanEmail, otp, expiresAt]
    );
  }

  const emailRes = await sendPasswordResetOtpEmail({
    to: user.email,
    name: user.name,
    otp,
    expiresInMinutes
  });

  return {
    email: user.email,
    expiresInMinutes,
    // Only when no mailbox is configured in development. Never expose the OTP in production.
    ...(emailRes.simulated && process.env.NODE_ENV !== 'production' ? { devOtp: otp } : {})
  };
}

export async function verifyPasswordResetOtp({ email, otp }) {
  const cleanEmail = email.trim().toLowerCase();
  const cleanOtp = String(otp).trim();

  let resetRecord = null;
  if (isUsingFallback()) {
    const store = getMemoryStore();
    if (!store.password_resets) store.password_resets = [];
    const active = store.password_resets
      .filter(r => r.email.toLowerCase() === cleanEmail && !r.is_verified && new Date(r.expires_at) > new Date())
      .sort((a, b) => b.id - a.id);
    resetRecord = active[0] || null;
  } else {
    const rows = await executeQuery(
      'SELECT * FROM password_resets WHERE LOWER(email) = ? AND is_verified = 0 AND expires_at > NOW() ORDER BY id DESC LIMIT 1',
      [cleanEmail]
    );
    resetRecord = rows[0] || null;
  }

  if (!resetRecord) {
    const error = new Error('Verification code has expired or is invalid. Please request a new code.');
    error.statusCode = 400;
    error.code = 'OTP_EXPIRED';
    throw error;
  }

  if (resetRecord.attempts >= 5) {
    const error = new Error('Too many invalid attempts. Please request a new verification code.');
    error.statusCode = 429;
    error.code = 'TOO_MANY_ATTEMPTS';
    throw error;
  }

  if (resetRecord.otp !== cleanOtp) {
    if (isUsingFallback()) {
      resetRecord.attempts = (resetRecord.attempts || 0) + 1;
    } else {
      await executeQuery('UPDATE password_resets SET attempts = attempts + 1 WHERE id = ?', [resetRecord.id]);
    }
    const currentAttempts = (resetRecord.attempts || 0) + 1;
    const remaining = Math.max(0, 5 - currentAttempts);
    const error = new Error(`Invalid verification code. ${remaining > 0 ? remaining + ' attempts remaining.' : 'Please request a new code.'}`);
    error.statusCode = 400;
    error.code = 'INVALID_OTP';
    throw error;
  }

  const resetToken = crypto.randomUUID();

  if (isUsingFallback()) {
    resetRecord.is_verified = 1;
    resetRecord.reset_token = resetToken;
  } else {
    await executeQuery(
      'UPDATE password_resets SET is_verified = 1, reset_token = ? WHERE id = ?',
      [resetToken, resetRecord.id]
    );
  }

  return {
    verified: true,
    resetToken
  };
}

export async function resetPasswordWithToken({ email, resetToken, newPassword }) {
  const cleanEmail = email.trim().toLowerCase();

  let resetRecord = null;
  if (isUsingFallback()) {
    const store = getMemoryStore();
    if (!store.password_resets) store.password_resets = [];
    resetRecord = store.password_resets.find(
      r => r.email.toLowerCase() === cleanEmail && r.reset_token === resetToken && r.is_verified && new Date(r.expires_at) > new Date()
    );
  } else {
    const rows = await executeQuery(
      'SELECT * FROM password_resets WHERE LOWER(email) = ? AND reset_token = ? AND is_verified = 1 AND expires_at > NOW() ORDER BY id DESC LIMIT 1',
      [cleanEmail, resetToken]
    );
    resetRecord = rows[0] || null;
  }

  if (!resetRecord) {
    const error = new Error('Reset session has expired or is invalid. Please request a new verification code.');
    error.statusCode = 400;
    error.code = 'INVALID_RESET_SESSION';
    throw error;
  }

  // Checked before the reset session is consumed, so the user can try another password.
  const account = isUsingFallback()
    ? getMemoryStore().users.find(u => u.email.toLowerCase() === cleanEmail)
    : (await executeQuery('SELECT name FROM users WHERE LOWER(email) = ? LIMIT 1', [cleanEmail]))[0];
  assertPasswordAllowed({ password: newPassword, name: account?.name, email: cleanEmail });

  const passwordHash = await bcrypt.hash(newPassword, 10);

  if (isUsingFallback()) {
    const store = getMemoryStore();
    const user = store.users.find(u => u.email.toLowerCase() === cleanEmail);
    if (user) {
      user.password_hash = passwordHash;
      user.updated_at = new Date();
    }
    resetRecord.reset_token = null;
    resetRecord.expires_at = new Date();
  } else {
    await executeQuery('UPDATE users SET password_hash = ?, updated_at = NOW() WHERE LOWER(email) = ?', [passwordHash, cleanEmail]);
    await executeQuery('UPDATE password_resets SET expires_at = NOW(), reset_token = NULL WHERE id = ?', [resetRecord.id]);
  }

  return { success: true, message: 'Password has been reset successfully' };
}

export async function sendWorkspaceProfileOtp(userId) {
  const users = await executeQuery('SELECT id, name, email FROM users WHERE id = ? LIMIT 1', [userId]);
  if (!users || users.length === 0) {
    const err = new Error('User not found');
    err.statusCode = 404;
    throw err;
  }
  const u = users[0];
  return requestRegisterEmailOtp({ email: u.email, name: u.name });
}

export async function verifyWorkspaceProfileOtp(userId, otp) {
  const users = await executeQuery('SELECT id, email FROM users WHERE id = ? LIMIT 1', [userId]);
  if (!users || users.length === 0) {
    const err = new Error('User not found');
    err.statusCode = 404;
    throw err;
  }
  return verifyRegisterEmailOtp({ email: users[0].email, otp });
}

export async function updateWorkspaceProfile(userId, { verificationToken, businessName, name, newPassword }) {
  await ensureEmailVerificationsTable();
  const users = await executeQuery('SELECT * FROM users WHERE id = ? LIMIT 1', [userId]);
  if (!users || users.length === 0) {
    const err = new Error('User not found');
    err.statusCode = 404;
    throw err;
  }
  const user = users[0];
  const cleanEmail = user.email.trim().toLowerCase();

  let verifRecord = null;
  if (isUsingFallback()) {
    const store = getMemoryStore();
    verifRecord = (store.email_verifications || []).find(
      r => r.email.toLowerCase() === cleanEmail && r.verification_token === verificationToken && r.is_verified && new Date(r.expires_at) > new Date()
    );
  } else {
    const vRows = await executeQuery(
      'SELECT * FROM email_verifications WHERE LOWER(email) = ? AND verification_token = ? AND is_verified = 1 AND expires_at > NOW() ORDER BY id DESC LIMIT 1',
      [cleanEmail, verificationToken || '']
    );
    verifRecord = vRows[0] || null;
  }

  if (!verifRecord) {
    const error = new Error('Email OTP verification expired or invalid. Please verify your email with OTP first.');
    error.statusCode = 400;
    error.code = 'EMAIL_NOT_VERIFIED';
    throw error;
  }

  const nextUserName = typeof name === 'string' && name.trim() ? name.trim() : user.name;
  const nextBusinessName = typeof businessName === 'string' && businessName.trim() ? businessName.trim() : null;

  if (newPassword && newPassword.trim()) {
    assertPasswordAllowed({ password: newPassword.trim(), name: nextUserName, email: cleanEmail });
    const passwordHash = await bcrypt.hash(newPassword.trim(), 10);
    await executeQuery('UPDATE users SET name = ?, password_hash = ?, updated_at = NOW() WHERE id = ?', [
      nextUserName,
      passwordHash,
      user.id
    ]);
  } else if (nextUserName !== user.name) {
    await executeQuery('UPDATE users SET name = ?, updated_at = NOW() WHERE id = ?', [nextUserName, user.id]);
  }

  if (nextBusinessName && user.business_id && ['owner', 'admin', 'superadmin'].includes(user.role)) {
    await executeQuery('UPDATE businesses SET name = ?, updated_at = NOW() WHERE id = ?', [
      nextBusinessName,
      user.business_id
    ]);
  }

  if (isUsingFallback()) {
    verifRecord.verification_token = null;
    verifRecord.expires_at = new Date();
  } else {
    await executeQuery('UPDATE email_verifications SET expires_at = NOW(), verification_token = NULL WHERE id = ?', [
      verifRecord.id
    ]);
  }

  return getCurrentUser(user.id);
}

export default {
  register,
  requestRegisterEmailOtp,
  verifyRegisterEmailOtp,
  login,
  getCurrentUser,
  verifyUserPassword,
  requestPasswordResetOtp,
  verifyPasswordResetOtp,
  resetPasswordWithToken,
  sendWorkspaceProfileOtp,
  verifyWorkspaceProfileOtp,
  updateWorkspaceProfile
};
