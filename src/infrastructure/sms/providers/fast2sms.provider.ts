import { ISmsProvider, SendSmsOptions, SendSmsResult } from '../sms.types.js';
import { ENV } from '../../../config/env.js';
import { logger } from '../../../observability/logger.js';

export interface Fast2SmsConfig {
  apiKey?: string;
  baseUrl?: string;
  timeoutMs?: number;
  route?: string;
}

export class Fast2SmsProvider implements ISmsProvider {
  readonly name = 'fast2sms';
  private apiKey: string;
  private baseUrl: string;
  private timeoutMs: number;
  private route: string;

  constructor(config?: Fast2SmsConfig) {
    this.apiKey = config?.apiKey || (ENV as any).FAST2SMS_API_KEY || process.env.FAST2SMS_API_KEY || '';
    this.baseUrl = config?.baseUrl || (ENV as any).FAST2SMS_BASE_URL || process.env.FAST2SMS_BASE_URL || 'https://www.fast2sms.com';
    this.timeoutMs = config?.timeoutMs || Number((ENV as any).SMS_REQUEST_TIMEOUT_MS) || 10000;
    this.route = config?.route || (ENV as any).FAST2SMS_ROUTE || process.env.FAST2SMS_ROUTE || 'q'; // Default 'q' for Quick SMS
  }

  /**
   * Sanitizes mobile numbers into 10-digit Indian format (e.g. 9876543210)
   */
  private sanitizeMobile(mobile: string): string {
    return mobile.replace(/\D/g, '').slice(-10);
  }

  async sendSms(options: SendSmsOptions): Promise<SendSmsResult> {
    const cleanNumber = this.sanitizeMobile(options.to);
    if (cleanNumber.length !== 10) {
      logger.warn(`[Fast2SMS] Invalid mobile number: "${options.to}"`);
      return {
        success: false,
        provider: this.name,
        recipient: options.to,
        error: 'Invalid 10-digit Indian mobile number'
      };
    }

    if (!this.apiKey) {
      logger.warn('[Fast2SMS] Missing FAST2SMS_API_KEY in environment. SMS not dispatched to provider.');
      return {
        success: false,
        provider: this.name,
        recipient: cleanNumber,
        error: 'Fast2SMS API key is not configured'
      };
    }

    const endpoint = `${this.baseUrl.replace(/\/+$/, '')}/dev/bulkV2`;
    const payload = {
      route: this.route,
      message: options.message,
      language: 'english',
      flash: 0,
      numbers: cleanNumber
    };

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'authorization': this.apiKey,
          'accept': 'application/json',
          'content-type': 'application/json'
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(this.timeoutMs)
      });

      const data: any = await response.json().catch(() => null);

      if (!response.ok || (data && data.return === false)) {
        const errorMsg = data
          ? (Array.isArray(data.message) ? data.message.join(', ') : (data.message || `HTTP ${response.status}`))
          : `HTTP error ${response.status}`;

        logger.error(`[Fast2SMS] Error sending SMS to ${cleanNumber}: ${errorMsg}`, {
          statusCode: response.status,
          statusText: response.statusText
        });

        return {
          success: false,
          provider: this.name,
          recipient: cleanNumber,
          error: errorMsg,
          rawResponse: data
        };
      }

      logger.info(`[Fast2SMS] SMS sent successfully to ${cleanNumber}. RequestId: ${data?.request_id || 'N/A'}`);

      return {
        success: true,
        provider: this.name,
        messageId: data?.request_id || undefined,
        recipient: cleanNumber,
        rawResponse: data
      };
    } catch (err: any) {
      const isTimeout = err.name === 'TimeoutError' || err.name === 'AbortError';
      const errMsg = isTimeout
        ? `Request timed out after ${this.timeoutMs}ms`
        : (err.message || 'Network request failed');

      logger.error(`[Fast2SMS] Failed to send SMS to ${cleanNumber}: ${errMsg}`);

      return {
        success: false,
        provider: this.name,
        recipient: cleanNumber,
        error: errMsg
      };
    }
  }

  async sendOtp(mobile: string, otp: string): Promise<SendSmsResult> {
    const cleanNumber = this.sanitizeMobile(mobile);
    const message = `Your MedStore verification code is: ${otp}. Valid for 5 minutes. Do not share with anyone.`;
    return this.sendSms({
      to: cleanNumber,
      message,
      eventType: 'otp'
    });
  }
}
