import { Request, Response } from 'express';
import { OtpService } from './otp.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';

export class OtpController {
  private service = new OtpService();

  send = async (req: Request, res: Response) => {
    const { mobile } = req.body;
    const result = await this.service.sendOtp(mobile);
    return ApiResponse.success(res, result, 'OTP sent successfully');
  };

  verify = async (req: Request, res: Response) => {
    const { mobile, otp } = req.body;
    const isValid = await this.service.verifyOtp(mobile, otp);
    if (!isValid) {
      return ApiResponse.error(res, 'Invalid or expired OTP', 400);
    }
    return ApiResponse.success(res, { verified: true }, 'OTP verified successfully');
  };
}
