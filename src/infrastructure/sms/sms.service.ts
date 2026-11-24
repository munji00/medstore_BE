import { dispatchNotificationJob } from '../queue/queues/notification.queue.js';

export class SmsService {
  async sendOtp(mobile: string, otp: string): Promise<boolean> {
    console.log(`[SmsService] (Dev simulation) SMS OTP sent to ${mobile}: ${otp}`);
    await dispatchNotificationJob({
      channel: 'SMS',
      recipient: mobile,
      message: `Your MedStore verification code is: ${otp}. Valid for 5 minutes.`
    });
    return true;
  }

  async sendOrderStatusUpdate(mobile: string, orderNumber: string, status: string): Promise<boolean> {
    console.log(`[SmsService] Status update sent to ${mobile}: Order #${orderNumber} is now ${status}`);
    return true;
  }
}

export const smsService = new SmsService();
