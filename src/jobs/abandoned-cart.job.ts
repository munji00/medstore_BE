import { logger } from '../observability/logger.js';

export async function processAbandonedCartJob() {
  logger.info('[AbandonedCartJob] Scanning for abandoned carts older than 24 hours...');
  return { scanned: 0, reminded: 0 };
}
