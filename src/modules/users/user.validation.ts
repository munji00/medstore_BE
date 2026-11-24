import { z } from 'zod';

export const updateUserProfileSchema = z.object({
  name: z.string().min(2).optional(),
  email: z.string().email().optional()
});
