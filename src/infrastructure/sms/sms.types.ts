export type SmsEventType =
  | 'otp'
  | 'order_placed'
  | 'payment_successful'
  | 'order_confirmed'
  | 'order_shipped'
  | 'out_for_delivery'
  | 'order_delivered'
  | 'order_cancelled'
  | 'refund_initiated';

export interface SendSmsOptions {
  to: string; // 10-digit Indian mobile number (e.g. "9876543210" or "+91 9876543210")
  message: string;
  eventType?: SmsEventType;
  templateId?: string;
  variables?: Record<string, string | number>;
  idempotencyKey?: string;
}

export interface SendSmsResult {
  success: boolean;
  provider: string;
  messageId?: string;
  recipient: string;
  error?: string;
  rawResponse?: any;
}

export interface ISmsProvider {
  readonly name: string;
  sendSms(options: SendSmsOptions): Promise<SendSmsResult>;
  sendOtp?(mobile: string, otp: string): Promise<SendSmsResult>;
}

export interface OrderNotificationData {
  orderId: string;
  orderNumber: string;
  customerName: string;
  customerMobile: string;
  orderAmount: number;
  paymentStatus: string;
  trackingNumber?: string;
  courierName?: string;
  expectedDeliveryDate?: string;
  refundAmount?: number;
  reason?: string;
}
