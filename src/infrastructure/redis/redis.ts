import { Redis } from 'ioredis';
import { redisConfig } from '../../config/redis.config.js';
import { logger } from '../../observability/logger.js';

let redisClient: Redis | null = null;
let isRedisAvailable = false;

const redisTarget = `${redisConfig.host}:${redisConfig.port}/${redisConfig.db}`;

try {
  redisClient = new Redis({
    host: redisConfig.host,
    port: redisConfig.port,
    username: redisConfig.username,
    password: redisConfig.password || undefined,
    db: redisConfig.db,
    tls: redisConfig.tls,
    lazyConnect: true,
    connectTimeout: 2500,
    maxRetriesPerRequest: 1,
    retryStrategy: (times) => {
      // Allow brief reconnects in prod while failing fast locally if Redis is intentionally stopped
      if (process.env.NODE_ENV === 'test' || times > 5) return null;
      return Math.min(times * 500, 3000);
    }
  });

  redisClient.on('ready', () => {
    isRedisAvailable = true;
    logger.info(`✓ Redis connected & ready (${redisTarget})`);
  });

  redisClient.on('close', () => {
    isRedisAvailable = false;
  });

  redisClient.on('error', () => {
    isRedisAvailable = false;
  });
} catch {
  isRedisAvailable = false;
}

export const redis = redisClient;
export const isRedisConnected = () => isRedisAvailable;

export async function connectRedis(): Promise<boolean> {
  if (!redisClient) return false;
  try {
    await redisClient.connect();
    isRedisAvailable = true;
    return true;
  } catch (err: any) {
    isRedisAvailable = false;
    logger.warn(`ℹ️  Redis unavailable (${redisTarget}): ${err?.message || 'connection skipped'}. Using in-memory cache fallback.`);
    return false;
  }
}

export async function disconnectRedis() {
  if (redisClient) {
    try {
      await redisClient.quit();
    } catch {}
    isRedisAvailable = false;
  }
}
