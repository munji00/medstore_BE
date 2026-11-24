import { z } from 'zod';

export const createReturnRequestSchema = z.object({
  orderId: z.string().min(1),
  orderNumber: z.string().min(1),
  customerName: z.string().min(1),
  customerMobile: z.string().min(1),
  productId: z.string().min(1),
  productName: z.string().min(1),
  productImage: z.string().optional(),
  type: z.enum(['Return', 'Replacement']),
  reason: z.string().min(3),
  description: z.string().optional(),
  photos: z.array(z.string()).optional(),
  refundMethod: z.enum(['Source', 'Bank', 'StoreCredit']).default('Source'),
  bankDetails: z.object({
    accountNumber: z.string(),
    ifsc: z.string(),
    beneficiaryName: z.string()
  }).optional()
});

export const updateReturnStatusSchema = z.object({
  status: z.enum(['Requested', 'Approved', 'Picked up', 'Inspected', 'Refund issued', 'Rejected']),
  rejectionReason: z.string().optional()
});
