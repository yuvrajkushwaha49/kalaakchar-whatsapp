import crypto from 'crypto';
import { getRedisClient } from '../../utils/redisClient.js';

/**
 * LAYER 7A: REDIS CACHE (Permission-Aware, Tenant & Agent Isolated, Knowledge-Versioned)
 * - Exact query cache + normalized semantic-key cache
 * - Strict isolation by tenantId + agentId + permissionScope + knowledgeVersion
 * - Never leaks private user-specific answers across users or tenants
 */

const cacheStats = {
  hits: 0,
  misses: 0,
  invalidations: 0
};

function normalizeQuery(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildCacheKey({
  tenantId,
  agentId,
  userId,
  role,
  knowledgeVersion = 1,
  promptVersion = 1,
  query,
  isPrivateScope = false
}) {
  const normalized = normalizeQuery(query);
  const queryHash = crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 24);
  // Private/user-specific queries include userId so no cross-user cache leakage is possible
  const scopePart = isPrivateScope ? `u:${userId}:r:${role}` : `r:${role || 'public'}`;
  return `ai_cache:t:${tenantId}:a:${agentId}:kv:${knowledgeVersion}:pv:${promptVersion}:${scopePart}:${queryHash}`;
}

export async function getCachedResponse(params) {
  try {
    const redis = getRedisClient();
    const key = buildCacheKey(params);
    const raw = await redis.get(key);
    if (!raw) {
      cacheStats.misses++;
      return null;
    }
    cacheStats.hits++;
    return JSON.parse(raw);
  } catch {
    cacheStats.misses++;
    return null;
  }
}

export async function setCachedResponse(params, responsePayload, ttlSeconds = Number(process.env.AI_CACHE_TTL_SEC || 300)) {
  try {
    const redis = getRedisClient();
    const key = buildCacheKey(params);
    await redis.set(key, JSON.stringify(responsePayload), 'EX', ttlSeconds);
    return true;
  } catch {
    return false;
  }
}

export async function invalidateAgentCache(tenantId, agentId) {
  try {
    const redis = getRedisClient();
    const pattern = `ai_cache:t:${tenantId}:a:${agentId}:*`;
    const keys = await redis.keys(pattern);
    if (keys && keys.length > 0) {
      await redis.del(...keys);
      cacheStats.invalidations += keys.length;
    }
    return keys ? keys.length : 0;
  } catch {
    return 0;
  }
}

export function getCacheStats() {
  const total = cacheStats.hits + cacheStats.misses;
  return {
    ...cacheStats,
    hitRate: total > 0 ? Number(((cacheStats.hits / total) * 100).toFixed(2)) : 0
  };
}

export default {
  buildCacheKey,
  getCachedResponse,
  setCachedResponse,
  invalidateAgentCache,
  getCacheStats
};
