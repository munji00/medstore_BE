import { logger } from '../observability/logger.js';

export async function processEmailJob(jobData: any) {
  logger.info(`[EmailJob] Processing email dispatch to ${jobData.to}: ${jobData.subject}`);
  return { status: 'sent', timestamp: new Date().toISOString() };
}
