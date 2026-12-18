import crypto from 'crypto';
import { cache } from '../../infrastructure/redis/cache.js';
import { RedisKeys } from '../../infrastructure/redis/keys.js';
import { smsService } from '../../infrastructure/sms/sms.service.js';
import { ENV } from '../../config/env.js';
import { AppError } from '../../common/errors/app.error.js';
import { logger } from '../../observability/logger.js';
import { OtpResponseDto } from './otp.types.js';

export class OtpService {
  /**
   * Cleans and validates Indian 10-digit mobile number
   */
  public sanitizeMobile(mobile: string): string {
    if (!mobile || typeof mobile !== 'string') {
      throw new AppError('Mobile number is required', 400);
    }
    const cleanDigits = mobile.replace(/\D/g, '').slice(-10);
    if (cleanDigits.length !== 10 || !/^[6-9]\d{9}$/.test(cleanDigits)) {
      throw new AppError('Please enter a valid 10-digit Indian mobile number', 400);
    }
    return cleanDigits;
  }

  /**
   * Hashes the OTP with salt/mobile to prevent rainbow table attacks
   */
  private hashOtp(mobile: string, otp: string): string {
    return crypto.createHash('sha256').update(`${mobile}:${otp}:${ENV.JWT_SECRET || 'salt'}`).digest('hex');
  }

  /**
   * Request / Send a new OTP
   */
  async requestOtp(rawMobile: string, ip?: string): Promise<OtpResponseDto> {
    const cleanDigits = this.sanitizeMobile(rawMobile);
    const fullMobile = `+91 ${cleanDigits}`;

    // 1. Check Resend Cooldown
    const cooldownKey = RedisKeys.otpCooldown(cleanDigits);
    const inCooldown = await cache.get<string>(cooldownKey);
    if (inCooldown) {
      const remainingSeconds = await cache.ttl(cooldownKey);
      const waitTime = remainingSeconds > 0 ? remainingSeconds : ENV.OTP_RESEND_COOLDOWN_SECONDS;
      throw new AppError(`Please wait ${waitTime} seconds before requesting a new OTP`, 429);
    }

    // 2. Check Rate Limits
    const mobileRateKey = RedisKeys.otpRateLimitMobile(cleanDigits);
    const mobileRequests = await cache.incr(mobileRateKey, 3600); // 1 hour sliding window
    if (mobileRequests > ENV.OTP_RATE_LIMIT_MAX_PER_HOUR) {
      throw new AppError('Too many OTP requests for this mobile number. Please try again after an hour.', 429);
    }

    if (ip) {
      const cleanIp = ip.replace(/[^a-zA-Z0-9_.:-]/g, '');
      const ipRateKey = RedisKeys.otpRateLimitIp(cleanIp);
      const ipRequests = await cache.incr(ipRateKey, 3600);
      if (ipRequests > 15) { // 15 requests per hour per IP
        throw new AppError('Too many OTP requests from this network. Please try again after an hour.', 429);
      }
    }

    // 3. Cryptographically secure 6-digit OTP generation
    const otp = crypto.randomInt(100000, 1000000).toString();

    // 4. Hash and store OTP in Redis
    const hash = this.hashOtp(cleanDigits, otp);
    const hashKey = RedisKeys.otpHash(cleanDigits);
    await cache.set(hashKey, hash, ENV.OTP_EXPIRY_SECONDS);

    // 5. Set Cooldown & Reset Attempt Counter
    await cache.set(cooldownKey, '1', ENV.OTP_RESEND_COOLDOWN_SECONDS);
    await cache.del(RedisKeys.otpAttempts(cleanDigits));

    // 6. Send OTP via SMS service (Provider agnostic)
    await smsService.sendOtp(fullMobile, otp);

    const response: OtpResponseDto = {
      success: true,
      mobile: fullMobile,
      expiresInSeconds: ENV.OTP_EXPIRY_SECONDS,
      cooldownSeconds: ENV.OTP_RESEND_COOLDOWN_SECONDS,
      message: `OTP sent successfully to ${fullMobile}`
    };

    // Only expose devOtp in non-production simulation/mock environment
    const isMockProvider = ['mock', 'msg91_mock', 'test'].includes(ENV.SMS_PROVIDER?.toLowerCase() || '') || ENV.NODE_ENV === 'test';
    if (ENV.NODE_ENV !== 'production' && isMockProvider) {
      response.devOtp = otp;
    }

    return response;
  }

  /**
   * Resend OTP (aliases requestOtp with cooldown enforcement)
   */
  async resendOtp(rawMobile: string, ip?: string): Promise<OtpResponseDto> {
    return this.requestOtp(rawMobile, ip);
  }

  /**
   * Verify entered OTP
   */
  async verifyOtp(rawMobile: string, otp: string): Promise<boolean> {
    const cleanDigits = this.sanitizeMobile(rawMobile);

    if (!otp || typeof otp !== 'string' || !/^\d{6}$/.test(otp.trim())) {
      throw new AppError('Please enter a valid 6-digit OTP', 400);
    }

    const trimmedOtp = otp.trim();
    const hashKey = RedisKeys.otpHash(cleanDigits);
    const attemptsKey = RedisKeys.otpAttempts(cleanDigits);

    // 1. Retrieve stored OTP hash
    const storedHash = await cache.get<string>(hashKey);
    if (!storedHash) {
      throw new AppError('OTP has expired or was not requested. Please request a new OTP.', 400);
    }

    // 2. Increment and check verification attempts
    const attempts = await cache.incr(attemptsKey, ENV.OTP_EXPIRY_SECONDS);
    if (attempts > ENV.OTP_MAX_ATTEMPTS) {
      // Invalidate immediately to prevent brute force
      await cache.del(hashKey);
      await cache.del(attemptsKey);
      throw new AppError('Maximum verification attempts exceeded. Your OTP has been invalidated. Please request a new one.', 400);
    }

    // 3. Constant-time hash comparison
    const inputHash = this.hashOtp(cleanDigits, trimmedOtp);
    const isMatch = crypto.timingSafeEqual(Buffer.from(storedHash), Buffer.from(inputHash));

    if (!isMatch) {
      const remainingAttempts = Math.max(0, ENV.OTP_MAX_ATTEMPTS - attempts);
      if (remainingAttempts === 0) {
        await cache.del(hashKey);
        await cache.del(attemptsKey);
        throw new AppError('Invalid OTP. Maximum attempts exceeded. Please request a new OTP.', 400);
      }
      throw new AppError(`Invalid OTP. You have ${remainingAttempts} attempt(s) remaining.`, 400);
    }

    // 4. Successful verification: Invalidate OTP immediately to prevent reuse
    await cache.del(hashKey);
    await cache.del(attemptsKey);
    await cache.del(RedisKeys.otpCooldown(cleanDigits));

    logger.info(`[OTP] Successfully verified OTP for mobile ${cleanDigits}`);
    return true;
  }

  /**
   * Backward-compatible legacy sendOtp helper
   */
  async sendOtp(mobile: string) {
    return this.requestOtp(mobile);
  }
}

export const otpService = new OtpService();
