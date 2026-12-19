import { PrismaClient } from '@prisma/client';
import { databaseConfig } from '../../config/database.config.js';
import { logger } from '../../observability/logger.js';

declare global {
  var __prismaClient: PrismaClient | undefined;
}

let dbConnected = false;

export const prisma =
  global.__prismaClient ||
  new PrismaClient({
    datasources: {
      db: {
        url: databaseConfig.url
      }
    },
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error']
  });

if (process.env.NODE_ENV !== 'production') {
  global.__prismaClient = prisma;
}

export function isDatabaseConnected(): boolean {
  return dbConnected;
}

export async function connectDatabase(): Promise<boolean> {
  const start = Date.now();
  logger.debug(`[DB] Checking PostgreSQL connection (${databaseConfig.target})...`);
  try {
    await prisma.$connect();
    await prisma.$queryRawUnsafe('SELECT 1');
    dbConnected = true;
    logger.info(`✓ PostgreSQL connected via Prisma (${databaseConfig.target}) in ${Date.now() - start}ms`);
    return true;
  } catch (err: any) {
    dbConnected = false;
    logger.error(`✗ PostgreSQL NOT connected (${databaseConfig.target}) after ${Date.now() - start}ms: ${err.message}`);
    logger.warn('ℹ️  Running with in-memory resilient storage adapter fallback');
    return false;
  }
}

export const connectPrisma = connectDatabase;

export async function disconnectPrisma() {
  try {
    await prisma.$disconnect();
    await databaseConfig.close();
    dbConnected = false;
    logger.debug('[DB] PostgreSQL disconnected');
  } catch (e) {}
}
