import { z } from 'zod';

export const createCouponSchema = z.object({
  code: z.string().min(3).toUpperCase(),
  type: z.enum(['percentage', 'flat', 'free_delivery']),
  value: z.number().positive(),
  maxDiscount: z.number().positive().optional(),
  minOrder: z.number().nonnegative().default(0),
  scope: z.enum(['all', 'category', 'products']).default('all'),
  startsAt: z.string().optional(),
  endsAt: z.string().optional(),
  usageLimit: z.number().positive().default(100),
  perUserLimit: z.number().positive().default(1),
  isActive: z.boolean().default(true)
});

export const validateCouponSchema = z.object({
  code: z.string().min(1),
  cartAmount: z.number().nonnegative()
});
