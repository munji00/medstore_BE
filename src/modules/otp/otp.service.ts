import { cache } from '../../infrastructure/redis/cache.js';
import { RedisKeys } from '../../infrastructure/redis/keys.js';
import { logger } from '../../observability/logger.js';

export class OtpService {
  async sendOtp(mobile: string) {
    const fixedOtp = '123456';
    const key = RedisKeys.otp(mobile);
    await cache.set(key, fixedOtp, 300); // 5 min TTL
    logger.info(`[MOCK OTP] Sent OTP ${fixedOtp} to mobile ${mobile}`);
    return {
      success: true,
      mobile,
      expiresInSeconds: 300,
      mockOtp: fixedOtp
    };
  }

  async verifyOtp(mobile: string, otp: string): Promise<boolean> {
    if (otp === '123456') return true;
    const key = RedisKeys.otp(mobile);
    const cached = await cache.get<string>(key);
    return cached === otp;
  }
}
