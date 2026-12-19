import { prisma } from '../infrastructure/database/prisma.js';
import { logger } from '../observability/logger.js';
import { shiprocketClient } from '../modules/shiprocket/shiprocket.client.js';
import { shiprocketOrderService } from '../modules/shiprocket/shiprocket-order.service.js';

/**
 * Periodic failsafe job to verify pending Shiprocket checkout sessions that may have missed webhooks.
 */
export async function processShiprocketReconciliationJob(): Promise<{ checked: number; reconciled: number }> {
  if (!shiprocketClient.isConfigured()) {
    return { checked: 0, reconciled: 0 };
  }

  let pendingSessions: any[] = [];
  try {
    const cutoff = new Date(Date.now() - 2 * 60 * 1000); // older than 2 mins
    const maxAge = new Date(Date.now() - 24 * 60 * 60 * 1000); // within last 24h
    pendingSessions = await prisma.shiprocketCheckoutSession.findMany({
      where: {
        status: { in: ['CREATED', 'INITIATED'] },
        createdAt: { lte: cutoff, gte: maxAge }
      },
      take: 50,
      orderBy: { createdAt: 'desc' }
    });
  } catch {
    return { checked: 0, reconciled: 0 };
  }

  let reconciled = 0;
  for (const session of pendingSessions) {
    try {
      const details = await shiprocketClient.getOrderDetails(session.shiprocketOrderId);
      if (details.ok && details.result) {
        const status = String(details.result.status || '').toUpperCase();
        if (status === 'SUCCESS' || status === 'FAILED') {
          await shiprocketOrderService.ingestShiprocketOrder(details.result, 'ORDER_DETAILS_API', { verifyRemote: false });
          reconciled++;
        }
      }
    } catch (err: any) {
      logger.warn(`[ShiprocketReconcile] Failed to check order ${session.shiprocketOrderId}: ${err.message}`);
    }
  }

  if (reconciled > 0) {
    logger.info(`[ShiprocketReconcile] Checked ${pendingSessions.length} pending sessions, reconciled ${reconciled}.`);
  }
  return { checked: pendingSessions.length, reconciled };
}
