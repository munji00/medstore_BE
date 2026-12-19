import { ISmsProvider, SendSmsOptions, SendSmsResult } from '../sms.types.js';
import { logger } from '../../../observability/logger.js';

export interface MockSmsRecord {
  id: string;
  to: string;
  message: string;
  eventType?: string;
  timestamp: string;
}

export class MockSmsProvider implements ISmsProvider {
  readonly name = 'mock';
  private sentMessages: MockSmsRecord[] = [];

  async sendSms(options: SendSmsOptions): Promise<SendSmsResult> {
    const record: MockSmsRecord = {
      id: `mock_sms_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      to: options.to,
      message: options.message,
      eventType: options.eventType,
      timestamp: new Date().toISOString()
    };

    this.sentMessages.push(record);
    logger.info(`[MockSmsProvider] Simulated SMS to ${options.to}: "${options.message}"`);

    return {
      success: true,
      provider: this.name,
      messageId: record.id,
      recipient: options.to,
      rawResponse: { simulated: true, record }
    };
  }

  async sendOtp(mobile: string, otp: string): Promise<SendSmsResult> {
    return this.sendSms({
      to: mobile,
      message: `Your MedStore verification code is: ${otp}. Valid for 5 minutes.`,
      eventType: 'otp'
    });
  }

  getSentMessages(): MockSmsRecord[] {
    return [...this.sentMessages];
  }

  getLastMessage(): MockSmsRecord | undefined {
    return this.sentMessages[this.sentMessages.length - 1];
  }

  clear(): void {
    this.sentMessages = [];
  }
}
