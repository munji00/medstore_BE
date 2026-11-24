import { Request, Response } from 'express';
import { CheckoutService } from './checkout.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';

export class CheckoutController {
  private service = new CheckoutService();

  process = async (req: Request, res: Response) => {
    const user = (req as any).user || { id: 'usr_1', name: 'Mohd Umair', mobile: '+91 9876543210' };
    const order = await this.service.processCheckout(user.id, user.name, user.mobile, req.body);
    return ApiResponse.created(res, order, 'Order placed successfully');
  };
}
