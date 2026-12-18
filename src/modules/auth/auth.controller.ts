import { Request, Response } from 'express';
import { authService } from './auth.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';
import { handleError } from '../../common/errors/error.handler.js';

export class AuthController {
  private getClientIp(req: Request): string {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string') {
      return forwarded.split(',')[0].trim();
    }
    return req.ip || req.socket.remoteAddress || '127.0.0.1';
  }

  async requestOtp(req: Request, res: Response) {
    try {
      const ip = this.getClientIp(req);
      const result = await authService.requestOtp(req.body.mobile, ip);
      return ApiResponse.success(res, result, result.message);
    } catch (err) {
      return handleError(res, err);
    }
  }

  async verifyOtp(req: Request, res: Response) {
    try {
      const { mobile, otp, guestCartId } = req.body;
      const result = await authService.verifyOtp(mobile, otp, guestCartId);
      return ApiResponse.success(res, result, 'Authentication successful');
    } catch (err) {
      return handleError(res, err);
    }
  }

  async me(req: Request, res: Response) {
    return ApiResponse.success(res, (req as any).user || null);
  }
}

export const authController = new AuthController();
