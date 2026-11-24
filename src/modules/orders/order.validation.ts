import { z } from 'zod';

export const cancelOrderSchema = z.object({
  reason: z.string().min(3, 'Cancellation reason is required'),
  notifyCustomer: z.boolean().default(true),
  restockInventory: z.boolean().default(true),
  refundMethod: z.string().optional()
});
