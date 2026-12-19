import { prisma } from '../../infrastructure/database/prisma.js';
import { store } from '../../db/store.js';
import { AppError } from '../../common/errors/app.error.js';
import { ErrorCodes } from '../../common/errors/error.codes.js';
import { logger } from '../../observability/logger.js';
import { smsService } from '../../infrastructure/sms/sms.service.js';
import { shiprocketClient } from './shiprocket.client.js';

export interface InitiateShiprocketRefundInput {
  orderIdOrNumber: string;
  amount: number;
  reason?: string;
  adminName?: string;
  idempotencyKey?: string;
}

export class ShiprocketRefundService {
  /**
   * Initiates an idempotent refund via POST /api/v1/external/refund/initiate
   */
  public async initiateRefund(input: InitiateShiprocketRefundInput) {
    const amount = Number(input.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new AppError(400, ErrorCodes.INVALID_INPUT, 'Refund amount must be greater than 0');
    }

    // Locate internal order
    let order: any = null;
    try {
      order = await prisma.order.findFirst({
        where: {
          OR: [
            { id: input.orderIdOrNumber },
            { orderNumber: input.orderIdOrNumber },
            { shiprocketOrderId: input.orderIdOrNumber },
            { fastrrOrderId: input.orderIdOrNumber }
          ]
        }
      });
    } catch {}

    if (!order) {
      order = store.orders.find(
        (o: any) =>
          o.id === input.orderIdOrNumber ||
          o.orderNumber === input.orderIdOrNumber ||
          o.shiprocketOrderId === input.orderIdOrNumber ||
          o.fastrrOrderId === input.orderIdOrNumber
      );
    }

    if (!order) {
      throw new AppError(404, ErrorCodes.RESOURCE_NOT_FOUND, 'Order not found');
    }

    const maxRefundable = Number(order.exactTotal ?? order.total ?? 0);
    if (maxRefundable > 0 && amount > maxRefundable) {
      throw new AppError(400, ErrorCodes.INVALID_INPUT, `Refund amount (${amount}) exceeds order total (${maxRefundable})`);
    }

    const targetSrOrderId = order.platformOrderId || order.fastrrOrderId || order.shiprocketOrderId;
    if (!targetSrOrderId) {
      throw new AppError(400, ErrorCodes.INVALID_INPUT, 'Order does not have a Shiprocket order reference');
    }

    const idempotencyKey = input.idempotencyKey || `refund:${order.id}:${amount.toFixed(2)}`;

    // Check existing refund for idempotency
    try {
      const existingRefund = await prisma.shiprocketRefund.findUnique({ where: { idempotencyKey } });
      if (existingRefund) {
        logger.info(`[ShiprocketRefund] Returning cached idempotent refund for key ${idempotencyKey}`);
        return existingRefund;
      }
    } catch {}

    const apiRes = await shiprocketClient.initiateRefund({
      order_id: String(targetSrOrderId),
      amount
    });

    if (!apiRes.ok) {
      throw new AppError(
        apiRes.statusCode >= 400 ? apiRes.statusCode : 502,
        ErrorCodes.EXTERNAL_SERVICE_ERROR,
        apiRes.error || 'Failed to initiate Shiprocket refund'
      );
    }

    const innerData = apiRes.raw?.data?.data || apiRes.result?.data || apiRes.result || {};
    const refundRecord = {
      idempotencyKey,
      orderId: order.id,
      shiprocketOrderId: String(targetSrOrderId),
      amount,
      reason: input.reason || 'Admin initiated refund',
      refundRefId: innerData.id || null,
      transactionId: innerData.transaction_id || null,
      status: innerData.status || 'INITIATED',
      responsePayload: apiRes.raw || {}
    };

    let saved: any = refundRecord;
    try {
      saved = await prisma.shiprocketRefund.create({ data: refundRecord as any });
      if (amount >= maxRefundable) {
        await prisma.order.update({
          where: { id: order.id },
          data: { paymentStatus: 'REFUNDED' }
        });
      }
    } catch {}

    const storeOrd = store.orders.find(o => o.id === order.id);
    if (storeOrd && amount >= maxRefundable) {
      storeOrd.paymentStatus = 'Refunded';
    }

    store.auditLogs.unshift({
      id: `log_${Date.now()}`,
      adminName: input.adminName || 'Admin User',
      action: 'SHIPROCKET_REFUND_INITIATED',
      entity: 'Order',
      entityId: order.orderNumber || order.id,
      details: `Initiated Shiprocket refund of Rs. ${amount} for ${targetSrOrderId}. Status: ${refundRecord.status}`,
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    });

    if (order.customerMobile) {
      smsService.sendOrderEvent('refund_initiated', {
        orderId: order.id,
        orderNumber: order.orderNumber,
        orderAmount: order.total,
        refundAmount: amount,
        customerName: order.customerName,
        customerMobile: order.customerMobile,
        paymentStatus: 'Refunded'
      }).catch(() => {});
    }

    return saved;
  }

  /**
   * Fetches refund reports from POST /api/v1/external/refund/reports
   */
  public async getRefundReports(params: { from: string; to: string; page?: number }) {
    if (!params.from || !params.to) {
      throw new AppError(400, ErrorCodes.INVALID_INPUT, 'from and to dates (YYYY-MM-DD) are required');
    }
    const res = await shiprocketClient.getRefundReports({
      from: params.from,
      to: params.to,
      page: params.page ?? 0
    });

    if (!res.ok) {
      throw new AppError(
        res.statusCode >= 400 ? res.statusCode : 502,
        ErrorCodes.EXTERNAL_SERVICE_ERROR,
        res.error || 'Failed to fetch Shiprocket refund reports'
      );
    }

    return res.raw?.data || res.result;
  }
}

export const shiprocketRefundService = new ShiprocketRefundService();
