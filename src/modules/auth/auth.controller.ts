import { Request, Response } from 'express';
import { authService } from './auth.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';
import { handleError } from '../../common/errors/error.handler.js';

export class AuthController {
  async requestOtp(req: Request, res: Response) {
    try {
      const result = await authService.requestOtp(req.body.mobile);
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
