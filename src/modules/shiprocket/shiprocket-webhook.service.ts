import { prisma } from '../../infrastructure/database/prisma.js';
import { cache } from '../../infrastructure/redis/cache.js';
import { RedisKeys } from '../../infrastructure/redis/keys.js';
import { ENV } from '../../config/env.js';
import { logger } from '../../observability/logger.js';
import { AppError } from '../../common/errors/app.error.js';
import { ErrorCodes } from '../../common/errors/error.codes.js';
import { computePayloadHash, verifyShiprocketHmac } from './shiprocket.crypto.js';
import { shiprocketOrderService } from './shiprocket-order.service.js';
import { ShiprocketOrderDetailsPayload } from './shiprocket.types.js';

export interface WebhookIngestionResult {
  accepted: boolean;
  duplicate: boolean;
  deliveryKey: string;
  hmacVerified: boolean;
}

export class ShiprocketWebhookService {
  /**
   * Handles incoming POST /webhooks/shiprocket requests with HMAC validation,
   * fast idempotency check, audit persistence, and non-blocking async processing.
   */
  public async handleIncomingWebhook(params: {
    rawBody: Buffer | string;
    payload: ShiprocketOrderDetailsPayload;
    signatureHeader?: string;
    awaitProcessing?: boolean;
  }): Promise<WebhookIngestionResult> {
    const { rawBody, payload, signatureHeader, awaitProcessing = false } = params;

    if (!payload || !payload.order_id) {
      throw new AppError(400, ErrorCodes.INVALID_INPUT, 'Webhook payload must contain order_id');
    }

    let hmacVerified = false;
    const secret = ENV.SHIPROCKET_WEBHOOK_SECRET || ENV.SHIPROCKET_API_SECRET;

    if (signatureHeader) {
      hmacVerified = verifyShiprocketHmac(rawBody, signatureHeader, secret);
      if (!hmacVerified) {
        logger.warn(`[ShiprocketWebhook] Invalid HMAC signature received for order ${payload.order_id}`);
        throw new AppError(401, ErrorCodes.UNAUTHORIZED, 'Invalid Shiprocket webhook signature');
      }
    } else if (ENV.SHIPROCKET_REQUIRE_WEBHOOK_HMAC) {
      logger.warn(`[ShiprocketWebhook] Missing required HMAC signature header for order ${payload.order_id}`);
      throw new AppError(401, ErrorCodes.UNAUTHORIZED, 'Missing X-Api-HMAC-SHA256 header');
    }

    const srOrderId = String(payload.order_id);
    const eventStatus = String(payload.status || 'UNKNOWN').toUpperCase();
    const payloadHash = computePayloadHash(rawBody);
    const deliveryKey = `${srOrderId}:${eventStatus}:${payloadHash.slice(0, 16)}`;

    // 1. Fast Redis deduplication check
    const dedupCacheKey = RedisKeys.shiprocketWebhookDedup(deliveryKey);
    const alreadySeen = await cache.get<string>(dedupCacheKey);
    if (alreadySeen) {
      logger.info(`[ShiprocketWebhook] Duplicate webhook suppressed (Redis): ${deliveryKey}`);
      return { accepted: true, duplicate: true, deliveryKey, hmacVerified };
    }

    // 2. Durable PostgreSQL deduplication & audit log
    try {
      const existingEvent = await prisma.shiprocketWebhookEvent.findUnique({
        where: { deliveryKey }
      });
      if (existingEvent && existingEvent.processStatus === 'PROCESSED') {
        await cache.set(dedupCacheKey, 'processed', 86400).catch(() => {});
        logger.info(`[ShiprocketWebhook] Duplicate webhook suppressed (DB): ${deliveryKey}`);
        return { accepted: true, duplicate: true, deliveryKey, hmacVerified };
      }

      await prisma.shiprocketWebhookEvent.upsert({
        where: { deliveryKey },
        create: {
          deliveryKey,
          shiprocketOrderId: srOrderId,
          eventStatus,
          hmacVerified,
          sourceVerified: hmacVerified,
          processStatus: 'RECEIVED',
          payload: payload as any
        },
        update: {
          attempts: { increment: 1 }
        }
      });
    } catch (dbErr: any) {
      logger.warn(`[ShiprocketWebhook] Webhook event DB log skipped: ${dbErr.message}`);
    }

    // Mark seen in Redis to short-circuit rapid simultaneous retries
    await cache.set(dedupCacheKey, 'received', 3600).catch(() => {});

    const processTask = async () => {
      try {
        // Verify remotely with Shiprocket Details API if webhook wasn't HMAC-signed
        const verifyRemote = !hmacVerified;
        await shiprocketOrderService.ingestShiprocketOrder(payload, 'WEBHOOK', { verifyRemote });

        await prisma.shiprocketWebhookEvent.update({
          where: { deliveryKey },
          data: {
            processStatus: 'PROCESSED',
            processedAt: new Date()
          }
        }).catch(() => {});
        await cache.set(dedupCacheKey, 'processed', 86400).catch(() => {});
      } catch (err: any) {
        logger.error(`[ShiprocketWebhook] Processing failed for ${deliveryKey}: ${err.message}`);
        await prisma.shiprocketWebhookEvent.update({
          where: { deliveryKey },
          data: {
            processStatus: 'FAILED',
            errorMessage: err.message
          }
        }).catch(() => {});
      }
    };

    if (awaitProcessing) {
      await processTask();
    } else {
      // Respond 200 quickly (<50ms) and process transactionally immediately after
      setImmediate(() => {
        processTask().catch(() => {});
      });
    }

    return { accepted: true, duplicate: false, deliveryKey, hmacVerified };
  }
}

export const shiprocketWebhookService = new ShiprocketWebhookService();
