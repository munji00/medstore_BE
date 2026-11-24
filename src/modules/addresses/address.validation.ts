import { z } from 'zod';

export const createAddressSchema = z.object({
  fullName: z.string().min(2, 'Full name is required'),
  tag: z.enum(['Home', 'Work', 'Other']).default('Home'),
  phone: z.string().min(10, 'Valid phone number is required'),
  addressLine: z.string().min(5, 'Address line is required'),
  city: z.string().min(2, 'City is required'),
  state: z.string().min(2, 'State is required'),
  pincode: z.string().regex(/^\d{6}$/, 'Pincode must be 6 digits'),
  isDefault: z.boolean().optional()
});

export const updateAddressSchema = createAddressSchema.partial();
