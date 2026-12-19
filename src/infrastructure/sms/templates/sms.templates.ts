import { SmsEventType } from '../sms.types.js';

export const DEFAULT_SMS_TEMPLATES: Record<SmsEventType, string> = {
  otp: 'Your MedStore verification code is {{otp}}. It is valid for 5 minutes. Please do not share this code with anyone.',
  
  order_placed: 'Dear {{customerName}}, your MedStore order #{{orderNumber}} for Rs. {{orderAmount}} has been placed successfully. Thank you for choosing MedStore!',
  
  payment_successful: 'Dear {{customerName}}, payment of Rs. {{orderAmount}} for order #{{orderNumber}} was successful (Status: {{paymentStatus}}). We are preparing your order. - MedStore',
  
  order_confirmed: 'Dear {{customerName}}, your order #{{orderNumber}} has been confirmed and is being processed. Expected delivery: {{expectedDeliveryDate}}. - MedStore',
  
  order_shipped: 'Dear {{customerName}}, your order #{{orderNumber}} has been shipped via {{courierName}} (AWB: {{trackingNumber}}). Track delivery online. - MedStore',
  
  out_for_delivery: 'Dear {{customerName}}, your order #{{orderNumber}} is out for delivery today with {{courierName}}. Please keep your phone reachable. - MedStore',
  
  order_delivered: 'Dear {{customerName}}, your order #{{orderNumber}} has been delivered successfully. Thank you for shopping with MedStore!',
  
  order_cancelled: 'Dear {{customerName}}, your order #{{orderNumber}} has been cancelled. Reason: {{reason}}. Contact support for any queries. - MedStore',
  
  refund_initiated: 'Dear {{customerName}}, a refund of Rs. {{refundAmount}} for order #{{orderNumber}} has been initiated. It will reflect in your account within 5-7 business days. - MedStore'
};

export const SMS_TEMPLATES = DEFAULT_SMS_TEMPLATES;

/**
 * Replaces {{variable}} placeholders with values from variables dictionary
 */
export function renderTemplate(template: string, variables: Record<string, string | number> = {}): string {
  let rendered = template;
  for (const [key, value] of Object.entries(variables)) {
    const regex = new RegExp(`{{\\s*${key}\\s*}}`, 'g');
    rendered = rendered.replace(regex, String(value ?? ''));
  }
  return rendered;
}

/**
 * Helper to build an event SMS message
 */
export function buildEventMessage(event: SmsEventType, variables: Record<string, string | number> = {}): string {
  const template = DEFAULT_SMS_TEMPLATES[event] || DEFAULT_SMS_TEMPLATES.order_placed;
  return renderTemplate(template, variables);
}
