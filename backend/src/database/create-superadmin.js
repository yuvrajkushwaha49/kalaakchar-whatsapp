import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEV_STORE_PATH = path.resolve(__dirname, '../../.dev_store.json');

async function createSuperAdmin() {
  const email = (process.argv[2] || process.env.SUPERADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.argv[3] || process.env.SUPERADMIN_PASSWORD || '';
  const name = (process.argv[4] || process.env.SUPERADMIN_NAME || 'Super Admin').trim();

  if (!email || !password) {
    console.error('❌ Usage: node src/database/create-superadmin.js <email> <password> [name]');
    process.exit(1);
  }

  const passwordHash = await bcrypt.hash(password, 10);

  const host = process.env.DATABASE_HOST || process.env.DB_HOST || 'localhost';
  const port = parseInt(process.env.DATABASE_PORT || process.env.DB_PORT || '3306', 10);
  const user = process.env.DATABASE_USER || process.env.DB_USER || 'cf_user';
  const dbPassword = process.env.DATABASE_PASSWORD || process.env.DB_PASSWORD || 'cf_password';
  const database = process.env.DATABASE_NAME || process.env.DB_NAME || 'campaignflow';

  let connection;
  try {
    const connConfig = { host, port, user, password: dbPassword, database, connectTimeout: 8000 };
    if (process.env.DATABASE_SSL === 'true' || process.env.DB_SSL === 'true') {
      connConfig.ssl = { rejectUnauthorized: false };
    }

    connection = await mysql.createConnection(connConfig);
    await connection.query(
      `INSERT INTO users (business_id, name, email, password_hash, role, is_email_verified, status)
       VALUES (NULL, ?, ?, ?, 'superadmin', TRUE, 'active')
       ON DUPLICATE KEY UPDATE
         name = VALUES(name),
         password_hash = VALUES(password_hash),
         role = 'superadmin',
         is_email_verified = TRUE,
         status = 'active'`,
      [name, email, passwordHash]
    );

    console.log(`✅ [MySQL] Super Admin created/updated successfully: ${email} (${name})`);
  } catch (err) {
    console.warn(`⚠️ [MySQL] Could not connect to MySQL (${err.message}).`);
    if (process.env.NODE_ENV === 'production') {
      process.exitCode = 1;
      return;
    }

    // Fallback: update local .dev_store.json in development mode
    if (fs.existsSync(DEV_STORE_PATH)) {
      const store = JSON.parse(fs.readFileSync(DEV_STORE_PATH, 'utf8'));
      store.users = store.users || [];
      const existing = store.users.find((u) => (u.email || '').toLowerCase() === email);
      if (existing) {
        existing.name = name;
        existing.password_hash = passwordHash;
        existing.role = 'superadmin';
        existing.business_id = null;
        existing.is_email_verified = 1;
        existing.status = 'active';
      } else {
        const nextId = store.users.reduce((max, u) => Math.max(max, Number(u.id) || 0), 0) + 1;
        store.users.push({
          id: nextId,
          business_id: null,
          name,
          email,
          password_hash: passwordHash,
          role: 'superadmin',
          is_email_verified: 1,
          status: 'active',
          created_at: new Date().toISOString()
        });
      }
      fs.writeFileSync(DEV_STORE_PATH, JSON.stringify(store, null, 2));
      console.log(`✅ [Dev Store] Super Admin created/updated in .dev_store.json: ${email} (${name})`);
    } else {
      console.error('❌ No .dev_store.json found and MySQL is unreachable.');
      process.exitCode = 1;
    }
  } finally {
    if (connection) await connection.end();
  }
}

createSuperAdmin();
