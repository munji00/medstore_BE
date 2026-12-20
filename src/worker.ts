import { Worker } from 'bullmq';
import { redisConfig } from './config/redis.config.js';
import { QUEUE_NAMES } from './infrastructure/queue/queue.constants.js';
import { logger } from './observability/logger.js';
import { EmailService } from './infrastructure/email/email.service.js';
import { smsService } from './infrastructure/sms/sms.service.js';
import { mediaService } from './modules/media/media.service.js';

logger.info('🚀 Starting MedStore Queue Worker Process...');

const emailService = new EmailService();

// Email Queue Worker
const emailWorker = new Worker(
  QUEUE_NAMES.EMAIL,
  async job => {
    logger.info(`Processing Email Job [${job.id}]: ${job.name}`);
    const { to, subject, body } = job.data;
    await emailService.send(to, subject, body);
    return { sent: true };
  },
  {
    connection: {
      host: redisConfig.host,
      port: redisConfig.port,
      username: redisConfig.username,
      password: redisConfig.password || undefined,
      db: redisConfig.db,
      ...(redisConfig.tls ? { tls: redisConfig.tls } : {})
    }
  }
);

emailWorker.on('completed', job => {
  logger.info(`Email Job [${job.id}] completed successfully.`);
});

emailWorker.on('failed', (job, err) => {
  logger.error(`Email Job [${job?.id}] failed:`, err);
});

// Notification Queue Worker
const notificationWorker = new Worker(
  QUEUE_NAMES.NOTIFICATION,
  async job => {
    logger.info(`Processing Notification Job [${job.id}]: ${job.name}`);
    const { channel, recipient, message, event, orderData } = job.data;
    if (channel === 'SMS' && event && orderData) {
      await smsService.sendOrderEvent(event, orderData);
    } else if (channel === 'SMS' && recipient && message) {
      await smsService.sendSms({ to: recipient, message });
    }
    return { delivered: true };
  },
  {
    connection: {
      host: redisConfig.host,
      port: redisConfig.port,
      username: redisConfig.username,
      password: redisConfig.password || undefined,
      db: redisConfig.db,
      ...(redisConfig.tls ? { tls: redisConfig.tls } : {})
    }
  }
);

// Order Queue Worker
const orderWorker = new Worker(
  QUEUE_NAMES.ORDER,
  async job => {
    logger.info(`Processing Order Processing Job [${job.id}]: ${job.name}`);
    return { processed: true };
  },
  {
    connection: {
      host: redisConfig.host,
      port: redisConfig.port,
      username: redisConfig.username,
      password: redisConfig.password || undefined,
      db: redisConfig.db,
      ...(redisConfig.tls ? { tls: redisConfig.tls } : {})
    }
  }
);

// Cloudflare R2 Orphaned Media Cleanup Worker
const mediaCleanupWorker = new Worker(
  QUEUE_NAMES.MEDIA_CLEANUP,
  async job => {
    logger.info(`Processing Media Cleanup Job [${job.id}]: ${job.name}`);
    if (job.name === 'cleanup_orphans') {
      return mediaService.cleanupOrphanedObjects(job.data?.olderThanMinutes || 60);
    }
    const { objectKeys = [], reason = 'worker_retry', assetIds = [] } = job.data || {};
    return mediaService.safeDeleteObjectKeys(objectKeys, reason, assetIds);
  },
  {
    connection: {
      host: redisConfig.host,
      port: redisConfig.port,
      username: redisConfig.username,
      password: redisConfig.password || undefined,
      db: redisConfig.db,
      ...(redisConfig.tls ? { tls: redisConfig.tls } : {})
    }
  }
);

mediaCleanupWorker.on('failed', (job, err) => {
  logger.error(`Media Cleanup Job [${job?.id}] failed:`, err);
});

logger.info('Workers initialized for email, notification, order, and media-cleanup queues.');
