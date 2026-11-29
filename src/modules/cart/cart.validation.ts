import { z } from 'zod';

export const addToCartSchema = z.object({
  productId: z.string().min(1, 'Product ID is required'),
  quantity: z.number().int().positive().default(1),
  comboId: z.string().optional()
});

export const updateCartItemSchema = z.object({
  quantity: z.number().int().min(0, 'Quantity cannot be negative'),
  comboId: z.string().optional()
});

export const applyCouponSchema = z.object({
  code: z.string().min(1, 'Coupon code is required')
});
