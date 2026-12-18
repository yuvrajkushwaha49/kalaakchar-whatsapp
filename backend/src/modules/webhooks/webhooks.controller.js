import crypto from 'crypto';
import * as webhooksService from './webhooks.service.js';
import { verifyMetaSignature } from '../whatsapp/metaClient.js';
import { executeQuery, isUsingFallback } from '../../database/db.js';
import { decryptToken } from '../../utils/crypto.js';
import logger from '../../utils/logger.js';

const processedWebhookMemory = new Set();

async function checkAndMarkWebhookEvent(body, rawBody) {
  const firstEntry = body?.entry?.[0];
  const changeVal = firstEntry?.changes?.[0]?.value;
  const msgId = changeVal?.messages?.[0]?.id || changeVal?.statuses?.[0]?.id;
  const eventKey = msgId
    ? `meta:${msgId}:${changeVal?.statuses?.[0]?.status || 'msg'}`
    : `raw:${crypto.createHash('sha256').update(rawBody || JSON.stringify(body || {})).digest('hex')}`;

  if (isUsingFallback()) {
    if (processedWebhookMemory.has(eventKey)) return true;
    processedWebhookMemory.add(eventKey);
    if (processedWebhookMemory.size > 5000) {
      const oldest = processedWebhookMemory.values().next().value;
      processedWebhookMemory.delete(oldest);
    }
    return false;
  }

  try {
    const existing = await executeQuery(
      'SELECT id FROM webhook_events_processed WHERE event_key = ? LIMIT 1',
      [eventKey]
    );
    if (existing && existing.length > 0) return true;
    await executeQuery(
      'INSERT IGNORE INTO webhook_events_processed (event_key, source) VALUES (?, ?)',
      [eventKey, 'meta_whatsapp']
    );
    return false;
  } catch (err) {
    // If table doesn't exist yet before migration, fallback to memory set
    if (processedWebhookMemory.has(eventKey)) return true;
    processedWebhookMemory.add(eventKey);
    return false;
  }
}

export function getVerification(req, res) {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  const verifiedChallenge = webhooksService.verifyChallenge(mode, token, challenge);
  if (verifiedChallenge) {
    return res.status(200).send(verifiedChallenge);
  }

  logger.warn('[Webhook] Verification failed with invalid token');
  return res.sendStatus(403);
}

export async function handleWebhookEvent(req, res, next) {
  try {
    const entryMeta = req.body?.entry?.[0];
    const changeVal = entryMeta?.changes?.[0]?.value;
    logger.info('[Webhook] Incoming POST /api/webhooks/whatsapp', {
      hasSignature: Boolean(req.headers['x-hub-signature-256']),
      wabaId: entryMeta?.id || null,
      phoneNumberId: changeVal?.metadata?.phone_number_id || null,
      messagesCount: changeVal?.messages?.length || 0,
      statusesCount: changeVal?.statuses?.length || 0
    });

    // 1. Signature validation (HMAC SHA-256) - reject missing or invalid signatures
    const signature = req.headers['x-hub-signature-256'];
    const rawBody = req.rawBody || JSON.stringify(req.body);
    const allowUnsigned = process.env.ALLOW_UNSIGNED_WEBHOOKS === 'true';

    if (!signature && !allowUnsigned) {
      logger.warn('[Webhook] Missing x-hub-signature-256 header');
      return res.status(401).json({ success: false, error: 'Missing HMAC signature' });
    }

    if (signature) {
      let isValid = verifyMetaSignature(rawBody, signature);
      if (!isValid && !isUsingFallback()) {
        try {
          const configs = await executeQuery('SELECT encrypted_meta_app_secret FROM platform_meta_configs LIMIT 1');
          if (configs && configs[0]?.encrypted_meta_app_secret) {
            const dbSecret = decryptToken(configs[0].encrypted_meta_app_secret);
            if (dbSecret) {
              isValid = verifyMetaSignature(rawBody, signature, dbSecret);
            }
          }
        } catch (_) {}
      }

      if (!isValid) {
        logger.error('[Webhook] Meta signature verification failed');
        return res.status(401).json({ success: false, error: 'Invalid HMAC signature' });
      }
    }

    // 2. Idempotency check to prevent duplicate messages or leads
    const isDuplicate = await checkAndMarkWebhookEvent(req.body, rawBody);
    if (isDuplicate) {
      logger.info('[Webhook] Duplicate webhook event ignored');
      return res.status(200).json({ status: 'DUPLICATE_IGNORED' });
    }

    // 3. Acknowledge Meta immediately with 200
    res.status(200).json({ status: 'EVENT_RECEIVED' });

    // 4. Process payload asynchronously
    setImmediate(async () => {
      try {
        await webhooksService.processWebhookPayload(req.body);
      } catch (err) {
        logger.error('[Webhook] Async processing error', err);
      }
    });
  } catch (error) {
    next(error);
  }
}

export default {
  getVerification,
  handleWebhookEvent
};
