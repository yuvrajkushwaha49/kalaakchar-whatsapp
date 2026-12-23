import { createRequire } from 'module';
import { executeQuery, isUsingFallback } from '../../database/db.js';
import logger from '../../utils/logger.js';

const require = createRequire(import.meta.url);
const webpush = require('web-push');

let vapidConfigured = false;
let cachedVapid = null;

async function ensurePushTablesAndVapid() {
  if (vapidConfigured && cachedVapid) return cachedVapid;
  if (isUsingFallback()) return null;

  await executeQuery(`
    CREATE TABLE IF NOT EXISTS web_push_vapid_keys (
      id INT PRIMARY KEY DEFAULT 1,
      public_key VARCHAR(255) NOT NULL,
      private_key VARCHAR(255) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  await executeQuery(`
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      business_id BIGINT UNSIGNED NOT NULL,
      user_id BIGINT UNSIGNED NULL,
      endpoint VARCHAR(500) NOT NULL,
      p256dh VARCHAR(255) NOT NULL,
      auth VARCHAR(255) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_endpoint (endpoint(255)),
      INDEX idx_push_biz (business_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  let publicKey = process.env.VAPID_PUBLIC_KEY;
  let privateKey = process.env.VAPID_PRIVATE_KEY;

  if (!publicKey || !privateKey) {
    const rows = await executeQuery('SELECT public_key, private_key FROM web_push_vapid_keys WHERE id = 1 LIMIT 1');
    if (rows && rows[0]) {
      publicKey = rows[0].public_key;
      privateKey = rows[0].private_key;
    } else {
      const generated = webpush.generateVAPIDKeys();
      publicKey = generated.publicKey;
      privateKey = generated.privateKey;
      await executeQuery(
        `INSERT INTO web_push_vapid_keys (id, public_key, private_key)
         VALUES (1, ?, ?)
         ON DUPLICATE KEY UPDATE public_key = VALUES(public_key), private_key = VALUES(private_key)`,
        [publicKey, privateKey]
      );
    }
  }

  const subject = process.env.VAPID_SUBJECT || 'mailto:support@kalaakchar.in';
  webpush.setVapidDetails(subject, publicKey, privateKey);
  cachedVapid = { publicKey, privateKey };
  vapidConfigured = true;
  return cachedVapid;
}

export async function getVapidPublicKey() {
  const keys = await ensurePushTablesAndVapid();
  return keys?.publicKey || null;
}

export async function savePushSubscription({ businessId, userId, subscription }) {
  await ensurePushTablesAndVapid();
  const endpoint = subscription?.endpoint;
  const p256dh = subscription?.keys?.p256dh;
  const auth = subscription?.keys?.auth;
  if (!endpoint || !p256dh || !auth) {
    const err = new Error('Invalid push subscription payload');
    err.statusCode = 400;
    throw err;
  }

  await executeQuery(
    `INSERT INTO push_subscriptions (business_id, user_id, endpoint, p256dh, auth)
     VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE business_id = VALUES(business_id), user_id = VALUES(user_id), p256dh = VALUES(p256dh), auth = VALUES(auth)`,
    [Number(businessId), userId ? Number(userId) : null, endpoint, p256dh, auth]
  );
  return { subscribed: true };
}

export async function sendWebPushToTenant(businessId, { title, body, url = '/inbox', tag }) {
  try {
    const keys = await ensurePushTablesAndVapid();
    if (!keys || !businessId) return { sent: 0 };

    const subs = await executeQuery(
      `SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE business_id = ?`,
      [Number(businessId)]
    );
    if (!subs || subs.length === 0) return { sent: 0 };

    const payload = JSON.stringify({
      title: title || 'Pragati AI',
      body: body || '',
      url,
      tag: tag || `maitri_${Date.now()}`
    });

    let sent = 0;
    for (const s of subs) {
      try {
        await webpush.sendNotification(
          {
            endpoint: s.endpoint,
            keys: { p256dh: s.p256dh, auth: s.auth }
          },
          payload
        );
        sent++;
      } catch (err) {
        if (err.statusCode === 404 || err.statusCode === 410) {
          await executeQuery('DELETE FROM push_subscriptions WHERE id = ?', [s.id]).catch(() => {});
        } else {
          logger.warn(`[WebPush] Send notice (${s.id}): ${err.message}`);
        }
      }
    }
    return { sent };
  } catch (err) {
    logger.warn(`[WebPush] Tenant push notice: ${err.message}`);
    return { sent: 0 };
  }
}
