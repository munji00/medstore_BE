import { Request, Response } from 'express';
import { ShippingService } from './shipping.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';

export class ShippingController {
  private service = new ShippingService();

  checkPincode = async (req: Request, res: Response) => {
    const pincode = String(req.params.pincode);
    const result = await this.service.checkPincode(pincode);
    return ApiResponse.success(res, result);
  };
}
