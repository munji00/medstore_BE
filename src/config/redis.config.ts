import { ENV } from './env.js';

function parseRedisConnection() {
  if (ENV.REDIS_URL) {
    try {
      const parsed = new URL(ENV.REDIS_URL);
      const dbPath = parsed.pathname?.replace('/', '');
      return {
        url: ENV.REDIS_URL,
        host: parsed.hostname || ENV.REDIS_HOST,
        port: parsed.port ? parseInt(parsed.port, 10) : ENV.REDIS_PORT,
        username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
        password: parsed.password ? decodeURIComponent(parsed.password) : ENV.REDIS_PASSWORD,
        db: dbPath && /^\d+$/.test(dbPath) ? parseInt(dbPath, 10) : ENV.REDIS_DB,
        tls: parsed.protocol === 'rediss:' ? {} : undefined
      };
    } catch {
      // Fall back to discrete host/port fields if REDIS_URL is malformed
    }
  }

  return {
    url: undefined,
    host: ENV.REDIS_HOST,
    port: ENV.REDIS_PORT,
    username: undefined,
    password: ENV.REDIS_PASSWORD,
    db: ENV.REDIS_DB,
    tls: undefined
  };
}

const parsedRedis = parseRedisConnection();

export const redisConfig = {
  ...parsedRedis,
  maxRetriesPerRequest: 3,
  connectTimeout: 5000,
  defaultTtl: 300 // 5 minutes default cache TTL
};
