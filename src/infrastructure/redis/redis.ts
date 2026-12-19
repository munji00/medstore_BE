import { Redis } from 'ioredis';
import { redisConfig } from '../../config/redis.config.js';

let redisClient: Redis | null = null;
let isRedisAvailable = false;

try {
  redisClient = new Redis({
    host: redisConfig.host,
    port: redisConfig.port,
    username: redisConfig.username,
    password: redisConfig.password || undefined,
    db: redisConfig.db,
    tls: redisConfig.tls,
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    retryStrategy: () => null // don't hang if redis server not listening
  });

  redisClient.on('connect', () => {
    isRedisAvailable = true;
    console.log('✓ Redis connected on port', redisConfig.port);
  });

  redisClient.on('error', (_err) => {
    isRedisAvailable = false;
  });
} catch (e) {
  isRedisAvailable = false;
}

export const redis = redisClient;
export const isRedisConnected = () => isRedisAvailable;

export async function connectRedis() {
  if (redisClient) {
    try {
      await redisClient.connect();
      isRedisAvailable = true;
    } catch (e) {
      isRedisAvailable = false;
    }
  }
}

export async function disconnectRedis() {
  if (redisClient) {
    try {
      await redisClient.quit();
    } catch (e) {}
  }
}
