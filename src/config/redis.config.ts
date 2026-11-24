import { ENV } from './env.js';

export const redisConfig = {
  host: ENV.REDIS_HOST,
  port: ENV.REDIS_PORT,
  password: ENV.REDIS_PASSWORD,
  db: ENV.REDIS_DB,
  maxRetriesPerRequest: 3,
  connectTimeout: 5000,
  defaultTtl: 300 // 5 minutes default cache TTL
};
