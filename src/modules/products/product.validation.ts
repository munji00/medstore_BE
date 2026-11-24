import { z } from 'zod';

export const createProductSchema = z.object({
  name: z.string().min(2, 'Name is required'),
  sku: z.string().min(2, 'SKU is required'),
  price: z.number().positive(),
  mrp: z.number().positive(),
  stock: z.number().nonnegative(),
  category: z.string().min(2),
  dosageForm: z.string().default('Tablets'),
  primaryImage: z.string().url(),
  secondaryImage: z.string().url(),
  shortBenefit: z.string().optional(),
  description: z.string().optional()
});

export const updateProductRatingSchema = z.object({
  newRating: z.number().min(1).max(5),
  reviewMessage: z.string().optional(),
  dummyUserName: z.string().optional(),
  labelShown: z.string().default('MedStore team review'),
  internalReason: z.string().min(3, 'Internal reason is required for audit log')
});
