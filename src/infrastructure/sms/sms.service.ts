import { ISmsProvider, SendSmsOptions, SendSmsResult, SmsEventType, OrderNotificationData } from './sms.types.js';
import { SmsProviderFactory } from './sms-provider.factory.js';
import { buildEventMessage } from './templates/sms.templates.js';
import { cache } from '../redis/cache.js';
import { logger } from '../../observability/logger.js';
// Notification queue dispatch stopped while notification worker is disabled:
// import { dispatchNotificationJob } from '../queue/queues/notification.queue.js';

export class SmsService {
  private getProvider(): ISmsProvider {
    return SmsProviderFactory.getProvider();
  }

  /**
   * Universal provider-agnostic SMS dispatch with optional idempotency deduplication
   */
  async sendSms(options: SendSmsOptions): Promise<SendSmsResult> {
    // 1. Idempotency check if key provided
    if (options.idempotencyKey) {
      const dedupKey = `notif:sms:dedup:${options.idempotencyKey}`;
      const alreadySent = await cache.get<string>(dedupKey);
      if (alreadySent) {
        logger.info(`[SmsService] Suppressed duplicate SMS for key "${options.idempotencyKey}" to ${options.to}`);
        return {
          success: true,
          provider: 'deduplicated',
          recipient: options.to,
          messageId: alreadySent
        };
      }
    }

    // 2. Dispatch via active provider
    const provider = this.getProvider();
    const result = await provider.sendSms(options);

    // 3. Mark idempotency key if successful
    if (result.success && options.idempotencyKey) {
      const dedupKey = `notif:sms:dedup:${options.idempotencyKey}`;
      await cache.set(dedupKey, result.messageId || 'sent', 86400); // 24 hours
    }

    // Notification queue tracking disabled while notification worker is stopped
    // (avoids accumulating unconsumed Redis jobs or duplicate SMS triggers).
    // await dispatchNotificationJob({ channel: 'SMS', recipient: options.to, message: options.message });

    return result;
  }

  /**
   * Sends OTP for mobile number verification
   */
  async sendOtp(mobile: string, otp: string): Promise<SendSmsResult> {
    const provider = this.getProvider();
    if (typeof provider.sendOtp === 'function') {
      return provider.sendOtp(mobile, otp);
    }

    const message = buildEventMessage('otp', { otp });
    return this.sendSms({
      to: mobile,
      message,
      eventType: 'otp'
    });
  }

  /**
   * Sends order notification SMS for order lifecycle events (Order placed, confirmed, shipped, etc.)
   * Safe: Failures will NEVER throw or break the order business logic.
   */
  async sendOrderEvent(event: SmsEventType, order: OrderNotificationData): Promise<SendSmsResult> {
    try {
      if (!order.customerMobile) {
        logger.warn(`[SmsService] Cannot send ${event} SMS: Missing customer mobile number for order ${order.orderNumber}`);
        return {
          success: false,
          provider: 'none',
          recipient: '',
          error: 'Missing customer mobile number'
        };
      }

      const variables: Record<string, string | number> = {
        customerName: order.customerName || 'Valued Customer',
        orderNumber: order.orderNumber,
        orderId: order.orderId,
        orderAmount: order.orderAmount,
        paymentStatus: order.paymentStatus || 'Confirmed',
        trackingNumber: order.trackingNumber || 'Pending',
        courierName: order.courierName || 'our courier partner',
        expectedDeliveryDate: order.expectedDeliveryDate || '3-5 business days',
        refundAmount: order.refundAmount ?? order.orderAmount,
        reason: order.reason || 'Requested by customer'
      };

      const message = buildEventMessage(event, variables);
      const idempotencyKey = `order:${order.orderNumber || order.orderId}:${event}`;

      return await this.sendSms({
        to: order.customerMobile,
        message,
        eventType: event,
        variables,
        idempotencyKey
      });
    } catch (err: any) {
      logger.error(`[SmsService] Unexpected error sending ${event} SMS for order ${order.orderNumber}:`, err);
      return {
        success: false,
        provider: 'error',
        recipient: order.customerMobile || '',
        error: err.message
      };
    }
  }

  /**
   * Backward-compatible alias for existing callers
   */
  async sendOrderStatusUpdate(mobile: string, orderNumber: string, status: string): Promise<boolean> {
    let eventType: SmsEventType = 'order_confirmed';
    const lower = status.toLowerCase();

    if (lower.includes('placed')) eventType = 'order_placed';
    else if (lower.includes('confirm')) eventType = 'order_confirmed';
    else if (lower.includes('ship')) eventType = 'order_shipped';
    else if (lower.includes('out for delivery') || lower.includes('transit')) eventType = 'out_for_delivery';
    else if (lower.includes('deliver')) eventType = 'order_delivered';
    else if (lower.includes('cancel')) eventType = 'order_cancelled';
    else if (lower.includes('refund')) eventType = 'refund_initiated';

    const res = await this.sendOrderEvent(eventType, {
      orderId: orderNumber,
      orderNumber,
      customerName: 'Customer',
      customerMobile: mobile,
      orderAmount: 0,
      paymentStatus: status
    });

    return res.success;
  }
}

export const smsService = new SmsService();
