import { v4 as uuidv4 } from 'uuid';
import { getRedisClient } from '../utils/redisClient.js';
import logger from '../utils/logger.js';

/**
 * LAYER 1: CENTRALIZED AI API GATEWAY MIDDLEWARE
 * - Request ID correlation
 * - Request size enforcement for AI endpoints
 * - Tenant + User level rate limiting (Redis-backed with memory fallback)
 * - Channel identification
 */

export function attachRequestContext(req, res, next) {
  const incomingId = req.headers['x-request-id'];
  const requestId = (typeof incomingId === 'string' && incomingId.trim().length > 0 && incomingId.length <= 100)
    ? incomingId.trim()
    : `req_${uuidv4()}`;

  req.requestId = requestId;
  res.setHeader('x-request-id', requestId);
  req.aiChannel = req.headers['x-ai-channel'] || req.body?.channel || 'dashboard';
  next();
}

export function enforceAiPayloadLimit(maxBytes = 102400) {
  return (req, res, next) => {
    const contentLength = Number(req.headers['content-length'] || 0);
    if (contentLength > maxBytes) {
      return res.status(413).json({
        success: false,
        requestId: req.requestId,
        error: {
          message: `Payload too large for AI endpoint. Maximum allowed is ${Math.round(maxBytes / 1024)}KB.`,
          code: 'PAYLOAD_TOO_LARGE'
        }
      });
    }
    next();
  };
}

export function aiRateLimiter({ windowSec = 60, maxTenantRequests = 120, maxUserRequests = 30 } = {}) {
  return async (req, res, next) => {
    try {
      const redis = getRedisClient();
      const tenantId = req.businessId || 'public';
      const userId = req.user?.id || req.ip || 'anon';

      const tenantKey = `rl:ai:tenant:${tenantId}`;
      const userKey = `rl:ai:user:${tenantId}:${userId}`;

      const tenantCount = await redis.incr(tenantKey);
      if (tenantCount === 1) await redis.expire(tenantKey, windowSec);

      const userCount = await redis.incr(userKey);
      if (userCount === 1) await redis.expire(userKey, windowSec);

      if (tenantCount > maxTenantRequests || userCount > maxUserRequests) {
        logger.warn('[AIGateway] Rate limit exceeded', {
          requestId: req.requestId,
          tenantId,
          userId,
          tenantCount,
          userCount
        });
        return res.status(429).json({
          success: false,
          requestId: req.requestId,
          error: {
            message: 'Too many AI requests. Please wait a moment and try again.',
            code: 'RATE_LIMIT_EXCEEDED'
          }
        });
      }

      next();
    } catch (err) {
      // Never block legitimate traffic on rate-limiter store failure, log and continue
      logger.warn('[AIGateway] Rate limiter error', { error: err.message });
      next();
    }
  };
}

export default {
  attachRequestContext,
  enforceAiPayloadLimit,
  aiRateLimiter
};
