import { z } from 'zod';
import { ALLOWED_IMAGE_MIME_TYPES, getMaxBytesForResource } from '../../infrastructure/storage/image-inspector.js';

export const MediaResourceTypeSchema = z.enum(['PRODUCT', 'COMBO', 'CATEGORY', 'BANNER', 'BRAND', 'REVIEW']);

export const SafeResourceIdSchema = z
  .string()
  .trim()
  .min(1, 'resourceId is required')
  .max(128, 'resourceId is too long')
  .regex(/^[a-zA-Z0-9_-]+$/, 'resourceId contains invalid characters');

export const SafeVariantSchema = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .regex(/^[a-zA-Z0-9_-]+$/, 'variant contains invalid characters')
  .default('default');

export const PresignFileSchema = z.object({
  variant: SafeVariantSchema.optional(),
  mimeType: z
    .string()
    .trim()
    .toLowerCase()
    .refine((m) => ALLOWED_IMAGE_MIME_TYPES.has(m), {
      message: 'Unsupported image MIME type. Allowed: image/webp, image/jpeg, image/png, image/avif (SVG rejected).'
    }),
  fileSize: z.number().int().positive('fileSize must be greater than 0'),
  width: z.number().int().positive().max(10000).optional(),
  height: z.number().int().positive().max(10000).optional(),
  altText: z.string().trim().max(300).optional(),
  sortOrder: z.number().int().min(0).max(1000).optional(),
  isPrimary: z.boolean().optional()
});

export const PresignMediaSchema = z
  .object({
    resourceType: MediaResourceTypeSchema,
    resourceId: SafeResourceIdSchema,
    groupId: SafeResourceIdSchema.optional(),
    isDraft: z.boolean().optional(),
    files: z.array(PresignFileSchema).min(1).max(10)
  })
  .superRefine((data, ctx) => {
    const maxBytes = getMaxBytesForResource(data.resourceType);
    data.files.forEach((f, idx) => {
      if (f.fileSize > maxBytes) {
        const mb = (maxBytes / (1024 * 1024)).toFixed(0);
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['files', idx, 'fileSize'],
          message: `File size exceeds maximum ${mb} MB limit for ${data.resourceType}`
        });
      }
    });
  });

export const VerifyMediaSchema = z.object({
  assetIds: z.array(z.string().uuid('Invalid asset ID')).min(1).max(20)
});

export const PresignReviewMediaSchema = z
  .object({
    productId: SafeResourceIdSchema,
    files: z.array(PresignFileSchema).min(1).max(5)
  })
  .superRefine((data, ctx) => {
    const maxBytes = getMaxBytesForResource('REVIEW');
    data.files.forEach((f, idx) => {
      if (f.fileSize > maxBytes) {
        const mb = (maxBytes / (1024 * 1024)).toFixed(0);
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['files', idx, 'fileSize'],
          message: `Review image exceeds maximum ${mb} MB limit`
        });
      }
    });
  });

export const RegisterMediaSchema = z.object({
  resourceType: MediaResourceTypeSchema,
  resourceId: SafeResourceIdSchema,
  groups: z
    .array(
      z.object({
        groupId: z.string().trim().max(128).optional(),
        assetIds: z.array(z.string().uuid('Invalid asset ID')).min(1).max(10),
        altText: z.string().trim().max(300).optional(),
        sortOrder: z.number().int().min(0).max(1000).optional(),
        isPrimary: z.boolean().optional(),
        replaceObjectKey: z.string().trim().max(512).optional()
      })
    )
    .min(1)
    .max(20)
});

export const ReorderMediaSchema = z.object({
  orderedAssetIds: z.array(z.string().uuid()).min(1).max(50).optional(),
  orderedKeys: z.array(z.string().trim().min(1).max(512)).min(1).max(50).optional(),
  primaryObjectKey: z.string().trim().min(1).max(512).optional(),
  primaryAssetId: z.string().uuid().optional()
});
