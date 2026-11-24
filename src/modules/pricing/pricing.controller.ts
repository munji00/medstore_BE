import { Request, Response } from 'express';
import { PricingService } from './pricing.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';

export class PricingController {
  private service = new PricingService();

  calculate = (req: Request, res: Response) => {
    const { subtotal = 0, couponDiscount = 0, isCod = false } = req.body;
    const result = this.service.calculate(Number(subtotal), Number(couponDiscount), Boolean(isCod));
    return ApiResponse.success(res, result);
  };
}
