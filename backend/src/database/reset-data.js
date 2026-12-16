import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEV_STORE_PATH = path.resolve(__dirname, '../../.dev_store.json');

const TABLES_TO_CLEAR = [
  'whatsapp_message_media',
  'whatsapp_conversation_assignments',
  'whatsapp_conversation_notes',
  'whatsapp_conversation_events',
  'whatsapp_messages',
  'whatsapp_conversations',
  'inbound_conversations',
  'campaign_recipients',
  'messages',
  'campaigns',
  'templates',
  'keyword_auto_replies',
  'whatsapp_business_profiles',
  'whatsapp_accounts',
  'contact_group_members',
  'contact_groups',
  'contact_tags',
  'tags',
  'contact_consents',
  'import_rows',
  'import_jobs',
  'contacts',
  'audit_logs',
  'notifications',
  'webhook_events',
  'payment_transactions',
  'payment_orders',
  'usage_ledger',
  'subscriptions',
  'user_sessions',
  'password_resets',
  'businesses'
];

const KEEP_EMAIL = 'contactkalaakchar@gmail.com';

async function resetData() {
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
    await connection.query('SET FOREIGN_KEY_CHECKS = 0');

    for (const table of TABLES_TO_CLEAR) {
      try {
        await connection.query(`DELETE FROM \`${table}\``);
      } catch (err) {
        if (err.code !== 'ER_NO_SUCH_TABLE') {
          console.warn(`⚠️ [MySQL] Skipped ${table}: ${err.message}`);
        }
      }
    }

    await connection.query('DELETE FROM users WHERE LOWER(email) <> ?', [KEEP_EMAIL]);
    await connection.query('SET FOREIGN_KEY_CHECKS = 1');
    console.log(`✅ [MySQL] All operational data cleared. Preserved Super Admin: ${KEEP_EMAIL}`);
  } catch (err) {
    console.warn(`⚠️ [MySQL] Could not connect to MySQL (${err.message}).`);
    if (process.env.NODE_ENV === 'production') {
      process.exitCode = 1;
      return;
    }

    if (fs.existsSync(DEV_STORE_PATH)) {
      const store = JSON.parse(fs.readFileSync(DEV_STORE_PATH, 'utf8'));
      for (const key of TABLES_TO_CLEAR) {
        if (Array.isArray(store[key])) {
          store[key] = [];
        }
      }
      store.users = (store.users || []).filter(
        (u) => (u.email || '').toLowerCase() === KEEP_EMAIL
      );
      fs.writeFileSync(DEV_STORE_PATH, JSON.stringify(store, null, 2));
      console.log(`✅ [Dev Store] All operational data cleared in .dev_store.json. Preserved user: ${KEEP_EMAIL}`);
    } else {
      console.error('❌ No .dev_store.json found and MySQL is unreachable.');
      process.exitCode = 1;
    }
  } finally {
    if (connection) await connection.end();
  }
}

resetData();
