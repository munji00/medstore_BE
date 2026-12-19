import jwt from 'jsonwebtoken';
import { authRepository } from './auth.repository.js';
import { otpService } from '../otp/otp.service.js';
import { ENV } from '../../config/env.js';

export class AuthService {
  async requestOtp(mobile: string, ip?: string) {
    return otpService.requestOtp(mobile, ip);
  }

  async verifyOtp(mobile: string, otp: string, guestCartId?: string) {
    // 1. Verify OTP using provider-independent, hashed, secure OtpService
    await otpService.verifyOtp(mobile, otp);

    const cleanDigits = otpService.sanitizeMobile(mobile);
    const fullMobile = `+91 ${cleanDigits}`;

    // 2. Verify user exists or create account silently
    let user = await authRepository.findUserByMobile(fullMobile);
    if (!user) {
      user = await authRepository.createUser({ mobile: fullMobile });
    }

    // 3. Issue JWT session token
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
