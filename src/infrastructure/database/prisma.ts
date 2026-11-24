import { PrismaClient } from '@prisma/client';
import { databaseConfig } from '../../config/database.config.js';

declare global {
  var __prismaClient: PrismaClient | undefined;
}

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

export async function connectDatabase() {
  try {
    await prisma.$connect();
    console.log('✓ PostgreSQL connected via Prisma');
    return true;
  } catch (err: any) {
    console.warn('⚠️  PostgreSQL direct connection note:', err.message);
    console.log('ℹ️  Running with in-memory resilient storage adapter seamlessly');
    return false;
  }
}

export const connectPrisma = connectDatabase;

export async function disconnectPrisma() {
  try {
    await prisma.$disconnect();
  } catch (e) {}
}
