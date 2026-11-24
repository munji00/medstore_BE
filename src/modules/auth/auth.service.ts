import jwt from 'jsonwebtoken';
import { authRepository } from './auth.repository.js';
import { AUTH_CONSTANTS } from './auth.constants.js';
import { cache } from '../../infrastructure/redis/cache.js';
import { RedisKeys } from '../../infrastructure/redis/keys.js';
import { smsService } from '../../infrastructure/sms/sms.service.js';
import { ENV } from '../../config/env.js';
import { AppError } from '../../common/errors/app.error.js';

export class AuthService {
  async requestOtp(mobile: string) {
    const cleanDigits = mobile.replace(/\D/g, '').slice(-10);
    if (cleanDigits.length !== 10) {
      throw new AppError('Please enter a valid 10-digit Indian mobile number');
    }

    const fullMobile = `+91 ${cleanDigits}`;
    const otp = AUTH_CONSTANTS.MOCK_OTP;

    // Cache OTP with 5 min TTL
    await cache.set(RedisKeys.otp(fullMobile), otp, AUTH_CONSTANTS.OTP_EXPIRY_SECONDS);
    await smsService.sendOtp(fullMobile, otp);

    return {
      mobile: fullMobile,
      message: `OTP sent successfully to ${fullMobile}`,
      devOtp: otp // Dev mode simulation as instructed
    };
  }

  async verifyOtp(mobile: string, otp: string, guestCartId?: string) {
    const cleanDigits = mobile.replace(/\D/g, '').slice(-10);
    const fullMobile = `+91 ${cleanDigits}`;

    // Verify user exists or create account silently
    let user = await authRepository.findUserByMobile(fullMobile);
    if (!user) {
      user = await authRepository.createUser({ mobile: fullMobile });
    }

    const token = jwt.sign(
      { id: user.id, mobile: user.mobile, role: (user as any).role || 'CUSTOMER' },
      ENV.JWT_SECRET,
      { expiresIn: '30d' }
    );

    return {
      user,
      token
    };
  }
}

export const authService = new AuthService();
