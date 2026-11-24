import { CouponRepository } from './coupon.repository.js';
import { AppError } from '../../common/errors/app.error.js';
import { ErrorCodes } from '../../common/errors/error.codes.js';

export class CouponService {
  private repo = new CouponRepository();

  async getCoupons() {
    return this.repo.findAll();
  }

  async createCoupon(dto: any) {
    const existing = await this.repo.findByCode(dto.code);
    if (existing) {
      throw new AppError(400, ErrorCodes.RESOURCE_ALREADY_EXISTS, 'Coupon code already exists');
    }
    return this.repo.create(dto);
  }

  async validateCoupon(code: string, cartAmount: number) {
    const coupon = await this.repo.findByCode(code);
    if (!coupon || !coupon.isActive) {
      throw new AppError(400, ErrorCodes.INVALID_INPUT, 'Invalid or inactive coupon code');
    }

    if (cartAmount < coupon.minOrder) {
      throw new AppError(400, ErrorCodes.INVALID_INPUT, `Minimum order amount of ₹${coupon.minOrder} required for this coupon`);
    }

    let discount = 0;
    if (coupon.type === 'percentage') {
      discount = Math.round((cartAmount * coupon.value) / 100);
      if (coupon.maxDiscount && discount > coupon.maxDiscount) {
        discount = coupon.maxDiscount;
      }
    } else if (coupon.type === 'flat') {
      discount = Math.min(coupon.value, cartAmount);
    }

    return {
      coupon,
      discount,
      finalAmount: Math.max(0, cartAmount - discount)
    };
  }

  async toggleCoupon(id: string) {
    const updated = await this.repo.toggleActive(id);
    if (!updated) {
      throw new AppError(404, ErrorCodes.RESOURCE_NOT_FOUND, 'Coupon not found');
    }
    return updated;
  }
}
