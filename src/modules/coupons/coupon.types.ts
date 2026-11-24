export interface Coupon {
  id: string;
  code: string;
  type: 'percentage' | 'flat' | 'free_delivery';
  value: number;
  maxDiscount?: number;
  minOrder: number;
  scope: 'all' | 'category' | 'products';
  startsAt: string;
  endsAt: string;
  usageLimit: number;
  usedCount: number;
  perUserLimit: number;
  isActive: boolean;
}
