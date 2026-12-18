import { Request, Response } from 'express';
import { otpService } from './otp.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';
import { handleError } from '../../common/errors/error.handler.js';

export class OtpController {
  private getClientIp(req: Request): string {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string') {
      return forwarded.split(',')[0].trim();
    }
    return req.ip || req.socket.remoteAddress || '127.0.0.1';
  }

  send = async (req: Request, res: Response) => {
    try {
      const { mobile } = req.body;
      const ip = this.getClientIp(req);
      const result = await otpService.requestOtp(mobile, ip);
      return ApiResponse.success(res, result, result.message);
    } catch (err) {
      return handleError(res, err);
    }
  };

  verify = async (req: Request, res: Response) => {
    try {
      const { mobile, otp } = req.body;
      const isValid = await otpService.verifyOtp(mobile, otp);
      return ApiResponse.success(res, { verified: isValid }, 'OTP verified successfully');
    } catch (err) {
      return handleError(res, err);
    }
  };

  resend = async (req: Request, res: Response) => {
    try {
      const { mobile } = req.body;
      const ip = this.getClientIp(req);
      const result = await otpService.resendOtp(mobile, ip);
      return ApiResponse.success(res, result, result.message);
    } catch (err) {
      return handleError(res, err);
    }
  };
}

export const otpController = new OtpController();
