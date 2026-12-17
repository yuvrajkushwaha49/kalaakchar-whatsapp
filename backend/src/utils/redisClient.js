import Redis from 'ioredis';
import logger from './logger.js';

/**
 * Redis Client with Graceful In-Memory TTL Fallback
 * Uses ioredis when REDIS_URL is configured; otherwise falls back to isolated in-memory store
 * so local development and automated tests work seamlessly.
 */
class MemoryRedisFallback {
  constructor() {
    this.store = new Map();
  }

  _purgeExpired(key) {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt && Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry;
  }

  async get(key) {
    const entry = this._purgeExpired(key);
    return entry ? entry.value : null;
  }

  async set(key, value, mode, ttlSeconds) {
    const expiresAt = mode === 'EX' && ttlSeconds ? Date.now() + Number(ttlSeconds) * 1000 : null;
    this.store.set(key, { value: String(value), expiresAt });
    return 'OK';
  }

  async incr(key) {
    const entry = this._purgeExpired(key);
    const next = entry ? Number(entry.value) + 1 : 1;
    this.store.set(key, { value: String(next), expiresAt: entry ? entry.expiresAt : null });
    return next;
  }

  async expire(key, ttlSeconds) {
    const entry = this._purgeExpired(key);
    if (!entry) return 0;
    entry.expiresAt = Date.now() + Number(ttlSeconds) * 1000;
    return 1;
  }

  async del(...keys) {
    let count = 0;
    for (const k of keys) {
      if (this.store.delete(k)) count++;
    }
    return count;
  }

  async keys(pattern) {
    const regexStr = '^' + pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$';
    const regex = new RegExp(regexStr);
    const matched = [];
    for (const k of this.store.keys()) {
      if (this._purgeExpired(k) && regex.test(k)) {
        matched.push(k);
      }
    }
    return matched;
  }
}

let client = null;
let usingMemoryFallback = true;

export function getRedisClient() {
  if (client) return client;

  const redisUrl = process.env.REDIS_URL;
  if (redisUrl) {
    try {
      const redis = new Redis(redisUrl, {
        maxRetriesPerRequest: 2,
        enableReadyCheck: true,
        lazyConnect: true
      });
      redis.on('error', (err) => {
        logger.warn('[Redis] Connection error, operations may fall back', { error: err.message });
      });
      redis.on('connect', () => {
        usingMemoryFallback = false;
        logger.info('[Redis] Connected successfully');
      });
      client = redis;
      usingMemoryFallback = false;
      return client;
    } catch (err) {
      logger.warn('[Redis] Failed to initialize ioredis, using in-memory TTL fallback', { error: err.message });
    }
  }

  client = new MemoryRedisFallback();
  usingMemoryFallback = true;
  return client;
}

export function isRedisFallback() {
  return usingMemoryFallback;
}

export default {
  getRedisClient,
  isRedisFallback
};
