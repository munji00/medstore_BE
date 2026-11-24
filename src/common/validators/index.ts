import { z } from 'zod';

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  search: z.string().optional(),
  sort: z.string().optional()
});

export const idParamSchema = z.object({
  id: z.string().min(1, 'ID parameter is required')
});
