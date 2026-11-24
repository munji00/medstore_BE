import { Request, Response } from 'express';
import { PaymentService } from './payment.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';

export class PaymentController {
  private service = new PaymentService();

  createIntent = async (req: Request, res: Response) => {
    const result = await this.service.createIntent(req.body);
    return ApiResponse.success(res, result);
  };

  verify = async (req: Request, res: Response) => {
    const result = await this.service.verifyPayment(req.body);
    return ApiResponse.success(res, result, 'Payment verified successfully');
  };
}
