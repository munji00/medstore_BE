import { z } from 'zod';

export const requestOtpSchema = z.object({
  mobile: z.string().min(10, 'Mobile number must be at least 10 digits')
});

export const verifyOtpSchema = z.object({
  mobile: z.string().min(10),
  otp: z.string().min(4, 'OTP must be provided'),
  guestCartId: z.string().optional()
});
