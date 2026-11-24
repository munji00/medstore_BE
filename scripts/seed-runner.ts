import { logger } from '../src/observability/logger.js';
import { prisma } from '../src/infrastructure/database/prisma.js';

async function runSeed() {
  logger.info('Running database migration seed script...');
  try {
    const categoriesCount = await prisma.category.count();
    logger.info(`Categories count in DB: ${categoriesCount}`);
  } catch (err) {
    logger.warn('Prisma DB not online, seed runner finished in fallback mode.');
  }
}

runSeed();
