import { ENV } from './env.js';
import { resolveDatabaseConnection } from '../infrastructure/database/pg-bridge.js';

const resolved = await resolveDatabaseConnection(ENV.DATABASE_URL);

export const databaseConfig = {
  url: resolved.url,
  target: resolved.target,
  close: resolved.close,
  maxConnections: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000
};
