import { redis, isRedisConnected } from './redis.js';
import { redisConfig } from '../../config/redis.config.js';
import { safeJsonStringify } from '../../common/utils/json.js';

// In-memory memory fallback cache if Redis instance isn't listening
const memoryCache = new Map<string, { value: string; expiresAt: number }>();

export const cache = {
  async get<T>(key: string): Promise<T | null> {
    if (isRedisConnected() && redis) {
      try {
        const data = await redis.get(key);
        return data ? JSON.parse(data) : null;
      } catch (err) {
        // Fallback to memory
      }
    }

    const item = memoryCache.get(key);
    if (!item) return null;
    if (Date.now() > item.expiresAt) {
      memoryCache.delete(key);
      return null;
    }
    return JSON.parse(item.value) as T;
  },

  async set(key: string, value: any, ttlSeconds: number = redisConfig.defaultTtl): Promise<void> {
    const serialized = safeJsonStringify(value);
    if (isRedisConnected() && redis) {
      try {
        await redis.set(key, serialized, 'EX', ttlSeconds);
        return;
      } catch (err) {
        // Fallback
      }
    }

    memoryCache.set(key, {
      value: serialized,
      expiresAt: Date.now() + ttlSeconds * 1000
    });
  },

  async del(key: string): Promise<void> {
    if (isRedisConnected() && redis) {
      try {
        await redis.del(key);
      } catch (e) {}
    }
    memoryCache.delete(key);
  },

  async delByPrefix(prefix: string): Promise<void> {
    if (isRedisConnected() && redis) {
      try {
        let cursor = '0';
        do {
          const [nextCursor, keys] = await redis.scan(cursor, 'MATCH', `${prefix}*`, 'COUNT', 200);
          cursor = nextCursor;
          if (keys.length > 0) {
            await redis.del(...keys);
          }
        } while (cursor !== '0');
      } catch {}
    }
    for (const k of memoryCache.keys()) {
      if (k.startsWith(prefix)) {
        memoryCache.delete(k);
      }
    }
  },

  async remember<T>(key: string, ttlSeconds: number, fetcher: () => Promise<T>): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== null) {
      return cached;
    }
    const fresh = await fetcher();
    await this.set(key, fresh, ttlSeconds);
    return fresh;
  },

  async incr(key: string, ttlSeconds?: number): Promise<number> {
    if (isRedisConnected() && redis) {
      try {
        const val = await redis.incr(key);
        if (ttlSeconds && val === 1) {
          await redis.expire(key, ttlSeconds);
        }
        return val;
      } catch (err) {
        // Fallback to memory
      }
    }

    const item = memoryCache.get(key);
    let currentVal = 0;
    if (item && Date.now() <= item.expiresAt) {
      try {
        currentVal = parseInt(JSON.parse(item.value), 10) || 0;
      } catch {
        currentVal = 0;
      }
    }
    const newVal = currentVal + 1;
    const expiresAt = item && Date.now() <= item.expiresAt
      ? item.expiresAt
      : Date.now() + (ttlSeconds || 300) * 1000;

    memoryCache.set(key, {
      value: JSON.stringify(newVal),
      expiresAt
    });
    return newVal;
  },

  async ttl(key: string): Promise<number> {
    if (isRedisConnected() && redis) {
      try {
        return await redis.ttl(key);
      } catch (err) {}
    }
    const item = memoryCache.get(key);
    if (!item) return -2;
    const remaining = Math.ceil((item.expiresAt - Date.now()) / 1000);
    return remaining > 0 ? remaining : -2;
  }
};
