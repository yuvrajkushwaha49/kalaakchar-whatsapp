import { createAuditLog } from '../modules/logs/logs.service.js';

const SENSITIVE_KEYS = new Set([
  'password',
  'newpassword',
  'currentpassword',
  'confirmpassword',
  'token',
  'accesstoken',
  'access_token',
  'refreshtoken',
  'refresh_token',
  'apikey',
  'api_key',
  'secret',
  'clientsecret',
  'otp'
]);

const SKIP_PATH_PREFIXES = [
  '/api/health',
  '/api/webhooks',
  '/api/logs',
  '/api/activity-logs',
  '/api/notifications/ping',
  '/api/notifications/vapid-public-key',
  '/api/auth/refresh'
];

function sanitizePayload(val, depth = 0) {
  if (val === null || val === undefined || depth > 2) return undefined;
  if (Array.isArray(val)) {
    return val.slice(0, 10).map((item) => sanitizePayload(item, depth + 1));
  }
  if (typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      if (SENSITIVE_KEYS.has(k.toLowerCase())) {
        out[k] = '[REDACTED]';
      } else if (typeof v === 'string' && v.length > 300) {
        out[k] = `${v.slice(0, 300)}...`;
      } else if (v !== undefined) {
        out[k] = sanitizePayload(v, depth + 1);
      }
    }
    return out;
  }
  return val;
}

function classifyRequest(method, cleanPath) {
  const m = String(method || '').toUpperCase();
  const p = String(cleanPath || '').toLowerCase();

  let entityType = 'SYSTEM';
  if (p.startsWith('/api/auth')) entityType = 'AUTH';
  else if (p.startsWith('/api/campaigns')) entityType = 'CAMPAIGN';
  else if (p.startsWith('/api/contacts') || p.startsWith('/api/contact-groups')) entityType = 'CONTACT';
  else if (p.startsWith('/api/imports')) entityType = 'IMPORT';
  else if (p.startsWith('/api/whatsapp/conversations') || p.startsWith('/api/whatsapp/inbox')) entityType = 'INBOX';
  else if (p.startsWith('/api/whatsapp/templates')) entityType = 'TEMPLATE';
  else if (p.startsWith('/api/whatsapp') || p.startsWith('/api/meta')) entityType = 'WHATSAPP';
  else if (p.startsWith('/api/automations')) entityType = 'AUTOMATION';
  else if (p.startsWith('/api/auto-replies')) entityType = 'AUTO_REPLY';
  else if (p.startsWith('/api/leads')) entityType = 'LEAD';
  else if (p.startsWith('/api/agents')) entityType = 'AI_AGENT';
  else if (p.startsWith('/api/ai')) entityType = 'AI';
  else if (p.startsWith('/api/billing')) entityType = 'BILLING';
  else if (p.startsWith('/api/users')) entityType = 'TEAM';
  else if (p.startsWith('/api/admin')) entityType = 'ADMIN';
  else if (p.startsWith('/api/notifications')) entityType = 'NOTIFICATION';

  let action = `${entityType}_${m}`;
  if (p.includes('/auth/login')) action = 'USER_LOGIN';
  else if (p.includes('/auth/register')) action = 'USER_REGISTER';
  else if (p.includes('/auth/logout')) action = 'USER_LOGOUT';
  else if (p.includes('/auth/verify-password')) action = 'PASSWORD_VERIFIED';
  else if (p.includes('/campaigns') && p.includes('/launch')) action = 'CAMPAIGN_LAUNCH';
  else if (p.includes('/campaigns') && p.includes('/pause')) action = 'CAMPAIGN_PAUSED';
  else if (p.includes('/campaigns') && p.includes('/resume')) action = 'CAMPAIGN_RESUMED';
  else if (p.includes('/sync-templates')) action = 'TEMPLATE_SYNC';
  else if (p.includes('/reconnect')) action = 'WHATSAPP_RECONNECT';
  else if (p.includes('/verify')) action = 'WHATSAPP_VERIFY';
  else if (p.includes('/auto-connect') || p.includes('/connect')) action = 'WHATSAPP_CONNECT';
  else if (p.includes('/publish')) action = `${entityType}_PUBLISHED`;
  else if (p.includes('/pause')) action = `${entityType}_PAUSED`;
  else if (p.includes('/duplicate')) action = `${entityType}_DUPLICATED`;
  else if (p.includes('/ai-credits')) action = 'AI_CREDITS_UPDATED';
  else if (p.includes('/generate-copy')) action = 'AI_COPY_GENERATED';
  else if (p.includes('/chat')) action = `${entityType}_CHAT`;
  else if (p.includes('/send') || p.includes('/messages') || p.includes('/template')) action = 'MESSAGE_SENT';
  else if (m === 'POST') action = `${entityType}_CREATED`;
  else if (m === 'PUT' || m === 'PATCH') action = `${entityType}_UPDATED`;
  else if (m === 'DELETE') action = `${entityType}_DELETED`;

  const idMatch = cleanPath.match(/\/(\d+)(?:\/|$)/);
  const entityId = idMatch ? Number(idMatch[1]) : null;

  return { entityType, action, entityId };
}

export function auditLoggerMiddleware(req, res, next) {
  const method = String(req.method || '').toUpperCase();
  const cleanPath = (req.originalUrl || req.url || '').split('?')[0];

  const isMutating = method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';
  if (!isMutating || !cleanPath.startsWith('/api/')) {
    return next();
  }

  if (SKIP_PATH_PREFIXES.some((prefix) => cleanPath.startsWith(prefix))) {
    return next();
  }

  res.on('finish', () => {
    setImmediate(async () => {
      try {
        const userId = req.user?.id || res.locals?.auditUserId || null;
        let businessId = req.businessId || req.user?.business_id || res.locals?.auditBusinessId || null;

        if (!businessId && cleanPath.startsWith('/api/admin/businesses/')) {
          const bizMatch = cleanPath.match(/\/api\/admin\/businesses\/(\d+)/);
          if (bizMatch) businessId = Number(bizMatch[1]);
        }

        const { entityType, action, entityId } = classifyRequest(method, cleanPath);
        const ipAddress =
          (typeof req.headers['x-forwarded-for'] === 'string' && req.headers['x-forwarded-for'].split(',')[0].trim()) ||
          req.ip ||
          '127.0.0.1';

        const userName = req.user?.name || res.locals?.auditUserName || null;
        const userEmail = req.user?.email || res.locals?.auditUserEmail || req.body?.email || null;
        const userRole = req.user?.role || res.locals?.auditUserRole || null;

        await createAuditLog({
          businessId,
          userId,
          action,
          entityType,
          entityId,
          ipAddress,
          details: {
            method,
            path: cleanPath,
            statusCode: res.statusCode,
            success: res.statusCode < 400,
            userName,
            userEmail,
            userRole,
            payload: sanitizePayload(req.body)
          }
        });
      } catch (err) {
        console.error('[AuditLogger] Failed to persist activity log:', err.message);
      }
    });
  });

  next();
}
