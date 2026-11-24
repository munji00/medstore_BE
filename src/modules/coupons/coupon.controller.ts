import { Request, Response } from 'express';
import { CouponService } from './coupon.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';

export class CouponController {
  private service = new CouponService();

  getAll = async (_req: Request, res: Response) => {
    const list = await this.service.getCoupons();
    return ApiResponse.success(res, list);
  };

  create = async (req: Request, res: Response) => {
    const created = await this.service.createCoupon(req.body);
    return ApiResponse.created(res, created, 'Coupon created');
  };

  validate = async (req: Request, res: Response) => {
    const { code, cartAmount } = req.body;
    const result = await this.service.validateCoupon(code, Number(cartAmount));
    return ApiResponse.success(res, result, 'Coupon applied successfully');
  };

  toggle = async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const updated = await this.service.toggleCoupon(id);
    return ApiResponse.success(res, updated, 'Coupon status updated');
  };
}
