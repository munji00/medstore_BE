import { prisma } from '../../infrastructure/database/prisma.js';
import { store } from '../../db/store.js';
import { Coupon } from './coupon.types.js';

export class CouponRepository {
  async findAll(): Promise<Coupon[]> {
    try {
      const items = await prisma.coupon.findMany();
      if (items && items.length) return items as any;
    } catch (e) {}

    return store.coupons.filter(c => !c.isDeleted);
  }

  async findByCode(code: string): Promise<Coupon | null> {
    try {
      const item = await prisma.coupon.findUnique({ where: { code: code.toUpperCase() } });
      if (item) return item as any;
    } catch (e) {}

    return store.coupons.find(c => c.code.toUpperCase() === code.toUpperCase() && !c.isDeleted) || null;
  }

  async create(data: any): Promise<Coupon> {
    const coupon: Coupon = {
      id: `cpn_${Date.now()}`,
      code: data.code.toUpperCase(),
      type: data.type,
      value: data.value,
      maxDiscount: data.maxDiscount,
      minOrder: data.minOrder || 0,
      scope: data.scope || 'all',
      startsAt: data.startsAt || new Date().toISOString(),
      endsAt: data.endsAt || new Date(Date.now() + 30 * 86400000).toISOString(),
      usageLimit: data.usageLimit || 100,
      usedCount: 0,
      perUserLimit: data.perUserLimit || 1,
      isActive: data.isActive !== false
    };

    store.coupons.push(coupon as any);
    return coupon;
  }

  async toggleActive(id: string): Promise<Coupon | null> {
    const coupon = store.coupons.find(c => c.id === id);
    if (!coupon) return null;
    coupon.isActive = !coupon.isActive;
    return coupon;
  }
}
