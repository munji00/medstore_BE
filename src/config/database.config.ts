import { ENV } from './env.js';

function formatDatabaseUrl(rawUrl: string): string {
  if (!rawUrl) return rawUrl;
  // If the user pasted a password with an unencoded '@', e.g. postgres://user:pass@123@host:port/db
  const parts = rawUrl.split('@');
  if (parts.length > 2) {
    // There are multiple '@' symbols. The last part is host:port/db
    const hostPart = parts.pop();
    const credPart = parts.join('%40');
    return `${credPart}@${hostPart}`;
  }
  return rawUrl;
}

export const databaseConfig = {
  url: formatDatabaseUrl(ENV.DATABASE_URL),
  maxConnections: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000
};
