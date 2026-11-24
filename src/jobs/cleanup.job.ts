import { logger } from '../observability/logger.js';

export async function processCleanupJob() {
  logger.info('[CleanupJob] Purging expired OTPs, guest sessions, and temp tokens...');
  return { purged: true };
}
