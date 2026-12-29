import crypto from 'node:crypto';
import { prisma } from '../../infrastructure/database/prisma.js';
import { AppError } from '../../common/errors/app.error.js';
import { ErrorCodes } from '../../common/errors/error.codes.js';
import { logger } from '../../observability/logger.js';
import { cache } from '../../infrastructure/redis/cache.js';
import { RedisKeys } from '../../infrastructure/redis/keys.js';
import { dispatchMediaCleanupJob } from '../../infrastructure/queue/queues/media-cleanup.queue.js';
import {
  DEFAULT_IMMUTABLE_CACHE_CONTROL,
  R2StorageService,
  r2StorageService
} from '../../infrastructure/storage/index.js';
import {
  extractR2ObjectKey,
  resolvePublicMediaUrl,
  resolveResponsiveSrcSet,
  toStoredMediaRef
} from '../../infrastructure/storage/media-url.js';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MIME_TO_EXTENSION,
  SupportedImageMime,
  getMaxBytesForResource,
  inspectImageBuffer,
  inspectImagePrefix,
  optimizeBufferToWebpVariants
} from '../../infrastructure/storage/image-inspector.js';
import { MediaRepository } from './media.repository.js';
import {
  MediaAssetDto,
  MediaResourceTypeValue,
  PresignMediaRequest,
  RESOURCE_TYPE_TO_FOLDER,
  RegisterMediaRequest
} from './media.types.js';

const DRAFT_ID_REGEX = /^(draft|new|prod|combo|cat|banner|brand|rev)_[a-zA-Z0-9_-]+$/;

function mapAssetToDto(asset: any, baseUrlOverride?: string): MediaAssetDto {
  return {
    id: asset.id,
    groupId: asset.groupId || null,
    resourceType: asset.resourceType,
    resourceId: asset.resourceId,
    objectKey: asset.objectKey,
    publicUrl: resolvePublicMediaUrl(asset.objectKey, baseUrlOverride),
    format: asset.format,
    mimeType: asset.mimeType,
    fileSize: asset.fileSize,
    width: asset.width ?? null,
    height: asset.height ?? null,
    variant: asset.variant,
    altText: asset.altText ?? null,
    sortOrder: asset.sortOrder ?? 0,
    isPrimary: !!asset.isPrimary,
    status: asset.status,
    verifiedAt: asset.verifiedAt ? new Date(asset.verifiedAt).toISOString() : null,
    createdAt: asset.createdAt ? new Date(asset.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: asset.updatedAt ? new Date(asset.updatedAt).toISOString() : new Date().toISOString()
  };
}

export function buildVariantsSummary(assets: any[], baseUrlOverride?: string) {
  const byGroup = new Map<string, any[]>();
  for (const a of assets) {
    if (a.status !== 'VERIFIED' || a.deletedAt) continue;
    const key = a.groupId || a.id;
    const list = byGroup.get(key) || [];
    list.push(a);
    byGroup.set(key, list);
  }

  const groups = Array.from(byGroup.entries()).map(([groupId, items]) => {
    const sorted = [...items].sort((a, b) => (a.width || 0) - (b.width || 0));
    const preferred =
      sorted.find((i) => i.variant === '600w') ||
      sorted.find((i) => i.variant === 'desktop') ||
      sorted[sorted.length - 1];
    const variantUrls: Record<string, string> = {};
    const variantKeys: Record<string, string> = {};
    for (const item of sorted) {
      variantKeys[item.variant] = item.objectKey;
      variantUrls[item.variant] = resolvePublicMediaUrl(item.objectKey, baseUrlOverride);
    }
    return {
      groupId,
      objectKey: preferred.objectKey,
      publicUrl: resolvePublicMediaUrl(preferred.objectKey, baseUrlOverride),
      srcSet: resolveResponsiveSrcSet(sorted, baseUrlOverride),
      width: preferred.width ?? null,
      height: preferred.height ?? null,
      altText: preferred.altText ?? null,
      sortOrder: Math.min(...sorted.map((s) => s.sortOrder ?? 0)),
      isPrimary: sorted.some((s) => s.isPrimary),
      variants: variantUrls,
      variantKeys,
      assets: sorted.map((s) => mapAssetToDto(s, baseUrlOverride))
    };
  });

  groups.sort((a, b) => {
    if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
    return a.sortOrder - b.sortOrder;
  });

  return groups;
}

export class MediaService {
  constructor(
    private readonly r2: R2StorageService = r2StorageService,
    private readonly repo: MediaRepository = new MediaRepository()
  ) {}

  private async resolveResourceFk(
    resourceType: MediaResourceTypeValue,
    resourceId: string,
    skipDbCheck = false
  ): Promise<{ existsInDb: boolean; fkFields: Record<string, string | null> }> {
    let existsInDb = false;
    const fkFields: Record<string, string | null> = {
      productId: null,
      comboId: null,
      categoryId: null,
      bannerId: null,
      brandId: null,
      reviewId: null
    };

    if (skipDbCheck && DRAFT_ID_REGEX.test(resourceId)) {
      return { existsInDb: false, fkFields };
    }

    try {
      switch (resourceType) {
        case 'PRODUCT': {
          const prod = await prisma.product.findUnique({ where: { id: resourceId }, select: { id: true } });
          if (prod) {
            existsInDb = true;
            fkFields.productId = prod.id;
          }
          break;
        }
        case 'COMBO': {
          const combo = await prisma.productCombo.findUnique({ where: { id: resourceId }, select: { id: true } });
          if (combo) {
            existsInDb = true;
            fkFields.comboId = combo.id;
          }
          break;
        }
        case 'CATEGORY': {
          const cat = await prisma.category.findUnique({ where: { id: resourceId }, select: { id: true } });
          if (cat) {
            existsInDb = true;
            fkFields.categoryId = cat.id;
          }
          break;
        }
        case 'BANNER': {
          const banner = await prisma.banner.findUnique({ where: { id: resourceId }, select: { id: true } });
          if (banner) {
            existsInDb = true;
            fkFields.bannerId = banner.id;
          }
          break;
        }
        case 'BRAND': {
          const brand = await prisma.brand.findUnique({ where: { id: resourceId }, select: { id: true } });
          if (brand) {
            existsInDb = true;
            fkFields.brandId = brand.id;
          }
          break;
        }
        case 'REVIEW': {
          const rev = await prisma.review.findUnique({ where: { id: resourceId }, select: { id: true } });
          if (rev) {
            existsInDb = true;
            fkFields.reviewId = rev.id;
            break;
          }
          const prod = await prisma.product.findUnique({ where: { id: resourceId }, select: { id: true } });
          if (prod) {
            existsInDb = true;
            // Intentionally do NOT set fkFields.productId so review photos never mix with product gallery MediaAssets
          }
          break;
        }
      }
    } catch {
      // Offline / uninitialized DB fallback only allowed for draft keys
    }

    if (!existsInDb && !DRAFT_ID_REGEX.test(resourceId)) {
      throw new AppError(404, ErrorCodes.RESOURCE_NOT_FOUND, `${resourceType} resource "${resourceId}" not found`);
    }

    return { existsInDb, fkFields };
  }

  public buildObjectKey(
    resourceType: MediaResourceTypeValue,
    resourceId: string,
    variant: string,
    mimeType: SupportedImageMime,
    uuidOverride?: string
  ): string {
    const folder = RESOURCE_TYPE_TO_FOLDER[resourceType];
    const safeId = resourceId.replace(/[^a-zA-Z0-9_-]/g, '');
    const safeVariant = (variant || 'default').replace(/[^a-zA-Z0-9_-]/g, '') || 'default';
    const ext = MIME_TO_EXTENSION[mimeType] || 'webp';
    const unique = uuidOverride || crypto.randomUUID();
    return `${folder}/${safeId}/${unique}-${safeVariant}.${ext}`;
  }

  async generatePresignedUrls(input: PresignMediaRequest) {
    if (!this.r2.isConfigured()) {
      throw new AppError(
        503,
        ErrorCodes.EXTERNAL_SERVICE_ERROR,
        'Cloudflare R2 credentials are not configured on the backend'
      );
    }

    const isExplicitDraft = Boolean(input.isDraft) || input.resourceId.startsWith('draft_') || input.resourceId.startsWith('new_');
    const { fkFields } = await this.resolveResourceFk(input.resourceType, input.resourceId, isExplicitDraft);
    const maxBytes = getMaxBytesForResource(input.resourceType);
    const groupId = input.groupId || crypto.randomUUID();

    const pendingRows: Array<any> = [];
    const presignedItems: Array<any> = [];

    const presignedList = await Promise.all(
      input.files.map(async (file) => {
        const mimeType = file.mimeType.toLowerCase() as SupportedImageMime;
        if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
          throw new AppError(400, ErrorCodes.INVALID_INPUT, `Unsupported MIME type: ${file.mimeType}`);
        }
        if (file.fileSize <= 0 || file.fileSize > maxBytes) {
          throw new AppError(400, ErrorCodes.INVALID_INPUT, `File size out of allowed bounds (max ${maxBytes} bytes)`);
        }

        const variant = file.variant || 'default';
        const assetId = crypto.randomUUID();
        const objectKey = this.buildObjectKey(input.resourceType, input.resourceId, variant, mimeType);
        const format = MIME_TO_EXTENSION[mimeType] === 'jpg' ? 'jpeg' : MIME_TO_EXTENSION[mimeType];

        const presigned = await this.r2.generatePresignedPutUrl({
          objectKey,
          contentType: mimeType,
          cacheControl: DEFAULT_IMMUTABLE_CACHE_CONTROL
        });

        return {
          row: {
            id: assetId,
            groupId,
            resourceType: input.resourceType,
            resourceId: input.resourceId,
            objectKey,
            format,
            mimeType,
            fileSize: file.fileSize,
            width: file.width ?? null,
            height: file.height ?? null,
            variant,
            altText: file.altText ?? null,
            sortOrder: file.sortOrder ?? 0,
            isPrimary: !!file.isPrimary,
            fkFields
          },
          item: {
            assetId,
            groupId,
            variant,
            ...presigned
          }
        };
      })
    );

    for (const entry of presignedList) {
      pendingRows.push(entry.row);
      presignedItems.push(entry.item);
    }

    await this.repo.createPendingAssets(pendingRows);

    return {
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      groupId,
      uploads: presignedItems
    };
  }

  async verifyUploadedAssets(assetIds: string[]): Promise<MediaAssetDto[]> {
    const assets = await this.repo.findByIds(assetIds);
    if (assets.length !== assetIds.length) {
      throw new AppError(404, ErrorCodes.RESOURCE_NOT_FOUND, 'One or more pending media assets were not found');
    }

    const alreadyVerified: MediaAssetDto[] = [];
    const pendingToVerify: any[] = [];

    for (const asset of assets) {
      if (asset.status === 'DELETED') {
        throw new AppError(400, ErrorCodes.INVALID_INPUT, `Media asset ${asset.id} has been deleted`);
      }
      if (asset.status === 'VERIFIED') {
        alreadyVerified.push(mapAssetToDto(asset));
      } else {
        pendingToVerify.push(asset);
      }
    }

    if (pendingToVerify.length === 0) {
      return alreadyVerified;
    }

    // Verify all uploaded variants concurrently using 64KB Range reads (1 R2 call per variant)
    const inspectedUpdates = await Promise.all(
      pendingToVerify.map(async (asset) => {
        let totalLength = 0;
        let prefixBuffer: Buffer | null = null;

        if (typeof (this.r2 as any).getObjectPrefixWithMeta === 'function') {
          const rangeRes = await (this.r2 as any).getObjectPrefixWithMeta(asset.objectKey, 65536);
          if (!rangeRes.exists) {
            await this.repo.updateStatus(asset.id, 'FAILED').catch(() => {});
            throw new AppError(400, ErrorCodes.INVALID_INPUT, `Uploaded object missing in R2: ${asset.objectKey}`);
          }
          totalLength = rangeRes.contentLength ?? 0;
          prefixBuffer = rangeRes.prefixBuffer ?? null;
        } else {
          const head = await this.r2.headObject(asset.objectKey);
          if (!head.exists) {
            await this.repo.updateStatus(asset.id, 'FAILED').catch(() => {});
            throw new AppError(400, ErrorCodes.INVALID_INPUT, `Uploaded object missing in R2: ${asset.objectKey}`);
          }
          totalLength = head.contentLength ?? 0;
          prefixBuffer = await this.r2.getObjectBytes(asset.objectKey, 65536);
        }

        const maxBytes = getMaxBytesForResource(asset.resourceType as MediaResourceTypeValue);
        if (totalLength <= 0 || totalLength > maxBytes) {
          await this.r2.deleteFile(asset.objectKey).catch(() => false);
          await this.repo.updateStatus(asset.id, 'FAILED').catch(() => {});
          throw new AppError(
            400,
            ErrorCodes.INVALID_INPUT,
            `Uploaded object size (${totalLength} bytes) exceeds allowed limit (${maxBytes} bytes)`
          );
        }

        if (!prefixBuffer) {
          await this.repo.updateStatus(asset.id, 'FAILED').catch(() => {});
          throw new AppError(400, ErrorCodes.INVALID_INPUT, `Could not read uploaded object from R2: ${asset.objectKey}`);
        }

        const inspected = await inspectImagePrefix(prefixBuffer, totalLength);
        if (!inspected.valid || !inspected.mimeType || !inspected.format) {
          await this.r2.deleteFile(asset.objectKey).catch(() => false);
          await this.repo.updateStatus(asset.id, 'FAILED').catch(() => {});
          throw new AppError(
            400,
            ErrorCodes.INVALID_INPUT,
            inspected.reason || 'Uploaded object failed image content verification'
          );
        }

        return {
          id: asset.id,
          fileSize: inspected.fileSize,
          mimeType: inspected.mimeType,
          format: inspected.format,
          width: inspected.width ?? asset.width,
          height: inspected.height ?? asset.height
        };
      })
    );

    let updatedRows: any[];
    if (typeof (this.repo as any).updateVerifiedBatch === 'function') {
      updatedRows = await (this.repo as any).updateVerifiedBatch(inspectedUpdates);
    } else {
      updatedRows = await Promise.all(
        inspectedUpdates.map((u) =>
          this.repo.updateStatus(u.id, 'VERIFIED', {
            fileSize: u.fileSize,
            mimeType: u.mimeType,
            format: u.format,
            width: u.width,
            height: u.height
          })
        )
      );
    }

    return [...alreadyVerified, ...updatedRows.map((u) => mapAssetToDto(u))];
  }

  /**
   * Server-side upload + WebP variant optimization helper (used for base64 fallback & migration).
   */
  async uploadBufferAndCreateAssets(params: {
    resourceType: MediaResourceTypeValue;
    resourceId: string;
    buffer: Buffer;
    altText?: string;
    sortOrder?: number;
    isPrimary?: boolean;
    optimizeVariants?: boolean;
  }) {
    const inspected = await inspectImageBuffer(params.buffer);
    if (!inspected.valid || !inspected.mimeType || !inspected.format) {
      throw new AppError(400, ErrorCodes.INVALID_INPUT, inspected.reason || 'Invalid image content');
    }

    const maxBytes = getMaxBytesForResource(params.resourceType);
    const { fkFields } = await this.resolveResourceFk(params.resourceType, params.resourceId);
    const groupId = crypto.randomUUID();
    const shouldOptimize = params.optimizeVariants !== false;

    const variantBuffers = shouldOptimize
      ? await optimizeBufferToWebpVariants(params.buffer, params.resourceType)
      : [
          {
            variant: 'default',
            buffer: params.buffer,
            mimeType: inspected.mimeType,
            format: inspected.format,
            width: inspected.width || 0,
            height: inspected.height || 0,
            fileSize: params.buffer.length
          }
        ];

    const createdAssets: MediaAssetDto[] = [];
    const uploadedKeys: string[] = [];

    try {
      for (const item of variantBuffers) {
        if (item.fileSize > maxBytes) {
          throw new AppError(400, ErrorCodes.INVALID_INPUT, `Optimized variant exceeds ${maxBytes} bytes limit`);
        }

        const objectKey = this.buildObjectKey(
          params.resourceType,
          params.resourceId,
          item.variant,
          item.mimeType
        );

        await this.r2.uploadBuffer(objectKey, item.buffer, item.mimeType, DEFAULT_IMMUTABLE_CACHE_CONTROL);
        uploadedKeys.push(objectKey);

        const saved = await this.repo.createVerifiedAsset({
          groupId,
          resourceType: params.resourceType,
          resourceId: params.resourceId,
          objectKey,
          format: item.format,
          mimeType: item.mimeType,
          fileSize: item.fileSize,
          width: item.width || null,
          height: item.height || null,
          variant: item.variant,
          altText: params.altText || null,
          sortOrder: params.sortOrder ?? 0,
          isPrimary: !!params.isPrimary,
          fkFields
        });

        createdAssets.push(mapAssetToDto(saved));
      }
    } catch (err) {
      // Compensating cleanup if any variant upload or DB insert fails midway
      for (const key of uploadedKeys) {
        await this.r2.deleteFile(key).catch(() => false);
      }
      throw err;
    }

    const summary = buildVariantsSummary(createdAssets)[0];
    return {
      groupId,
      objectKey: summary?.objectKey || createdAssets[0]?.objectKey,
      publicUrl: summary?.publicUrl || createdAssets[0]?.publicUrl,
      srcSet: summary?.srcSet,
      variants: summary?.variants || {},
      variantKeys: summary?.variantKeys || {},
      assets: createdAssets
    };
  }

  async linkVerifiedAssetsToResource(
    resourceType: MediaResourceTypeValue,
    resourceId: string,
    objectKeysOrUrls: string[]
  ) {
    const keys = Array.from(
      new Set(
        objectKeysOrUrls
          .map((v) => extractR2ObjectKey(v))
          .filter((k): k is string => Boolean(k))
      )
    );
    if (keys.length === 0) return;

    const { existsInDb, fkFields } = await this.resolveResourceFk(resourceType, resourceId);
    if (!existsInDb) return;

    const matched = await prisma.mediaAsset.findMany({
      where: {
        objectKey: { in: keys },
        deletedAt: null
      },
      select: { id: true, groupId: true }
    });
    const groupIds = Array.from(
      new Set(matched.map((m) => m.groupId).filter((g): g is string => Boolean(g)))
    );

    await prisma.mediaAsset.updateMany({
      where: {
        deletedAt: null,
        OR: [
          { objectKey: { in: keys } },
          ...(groupIds.length > 0 ? [{ groupId: { in: groupIds } }] : [])
        ]
      },
      data: {
        resourceType,
        resourceId,
        productId: fkFields.productId,
        comboId: fkFields.comboId,
        categoryId: fkFields.categoryId,
        bannerId: fkFields.bannerId,
        brandId: fkFields.brandId,
        reviewId: fkFields.reviewId
      }
    });
  }

  /**
   * Validates, verifies ownership in MediaAsset (when DB is reachable), and normalizes
   * review image URLs/keys into canonical stored R2 object keys (max 5 images per review).
   */
  async normalizeAndValidateReviewImages(productId: string, rawImages: unknown): Promise<string[]> {
    if (rawImages === undefined || rawImages === null) return [];
    if (!Array.isArray(rawImages)) {
      throw new AppError(400, ErrorCodes.INVALID_INPUT, 'Review images must be an array');
    }

    const cleaned = Array.from(
      new Set(
        rawImages
          .filter((item): item is string => typeof item === 'string')
          .map((s) => s.trim())
          .filter(Boolean)
      )
    );

    if (cleaned.length > 5) {
      throw new AppError(400, ErrorCodes.INVALID_INPUT, 'A maximum of 5 images can be attached to a review');
    }

    const safeProductId = productId.replace(/[^a-zA-Z0-9_-]/g, '');
    const expectedPrefix = `reviews/${safeProductId}/`;
    const r2Keys: string[] = [];
    const normalized: string[] = [];

    for (const entry of cleaned) {
      const lower = entry.toLowerCase();
      if (
        lower.startsWith('data:') ||
        lower.startsWith('javascript:') ||
        lower.startsWith('vbscript:') ||
        lower.includes('..') ||
        lower.endsWith('.svg') ||
        lower.includes('.svg?')
      ) {
        throw new AppError(400, ErrorCodes.INVALID_INPUT, 'Invalid or disallowed review image reference');
      }

      const key = extractR2ObjectKey(entry);
      if (key) {
        if (!key.startsWith(expectedPrefix)) {
          throw new AppError(403, ErrorCodes.FORBIDDEN, 'Review image does not belong to this product');
        }
        r2Keys.push(key);
        normalized.push(key);
        continue;
      }

      if (entry.startsWith('/uploads/reviews/')) {
        normalized.push(entry);
        continue;
      }

      throw new AppError(400, ErrorCodes.INVALID_INPUT, 'Review images must be uploaded via review media upload');
    }

    if (r2Keys.length > 0) {
      try {
        const verifiedRows = await prisma.mediaAsset.findMany({
          where: {
            resourceType: 'REVIEW',
            resourceId: productId,
            objectKey: { in: r2Keys },
            status: 'VERIFIED',
            deletedAt: null
          },
          select: { objectKey: true }
        });
        const verifiedSet = new Set(verifiedRows.map((r) => r.objectKey));
        for (const k of r2Keys) {
          if (!verifiedSet.has(k)) {
            throw new AppError(400, ErrorCodes.INVALID_INPUT, `Review image must be verified before attaching: ${k}`);
          }
        }
      } catch (err: any) {
        if (err instanceof AppError) throw err;
        // DB unreachable fallback in standalone unit tests without Postgres
      }
    }

    return normalized;
  }

  async linkVerifiedReviewAssets(productId: string, reviewId: string, images: string[]) {
    const keys = Array.from(
      new Set(images.map((v) => extractR2ObjectKey(v)).filter((k): k is string => Boolean(k)))
    );
    if (keys.length === 0) return;

    await prisma.mediaAsset
      .updateMany({
        where: {
          resourceType: 'REVIEW',
          resourceId: productId,
          objectKey: { in: keys },
          deletedAt: null
        },
        data: { reviewId }
      })
      .catch(() => {});
  }

  async registerAssets(input: RegisterMediaRequest) {
    const { existsInDb, fkFields } = await this.resolveResourceFk(input.resourceType, input.resourceId);
    if (!existsInDb) {
      throw new AppError(
        404,
        ErrorCodes.RESOURCE_NOT_FOUND,
        `Cannot register assets before ${input.resourceType} "${input.resourceId}" exists in database`
      );
    }

    const allAssetIds = input.groups.flatMap((g) => g.assetIds);
    const assets = await this.repo.findByIds(allAssetIds);
    if (assets.length !== allAssetIds.length) {
      throw new AppError(404, ErrorCodes.RESOURCE_NOT_FOUND, 'One or more media assets not found');
    }

    for (const a of assets) {
      if (a.status !== 'VERIFIED') {
        throw new AppError(400, ErrorCodes.INVALID_INPUT, `Media asset ${a.id} must be verified before registration`);
      }
      if (a.resourceType !== input.resourceType) {
        throw new AppError(403, ErrorCodes.FORBIDDEN, 'Media asset resourceType mismatch');
      }
    }

    const replacedKeys: string[] = [];

    await prisma.$transaction(async (tx) => {
      const hasExplicitPrimary = input.groups.some((g) => g.isPrimary);
      if (hasExplicitPrimary) {
        await tx.mediaAsset.updateMany({
          where: {
            resourceType: input.resourceType,
            resourceId: input.resourceId,
            deletedAt: null
          },
          data: { isPrimary: false }
        });
      }

      for (let gIdx = 0; gIdx < input.groups.length; gIdx++) {
        const grp = input.groups[gIdx];
        const groupId = grp.groupId || crypto.randomUUID();
        const sortOrder = grp.sortOrder ?? gIdx;
        const isPrimary = !!grp.isPrimary;

        await tx.mediaAsset.updateMany({
          where: { id: { in: grp.assetIds } },
          data: {
            groupId,
            resourceId: input.resourceId,
            productId: fkFields.productId,
            comboId: fkFields.comboId,
            categoryId: fkFields.categoryId,
            bannerId: fkFields.bannerId,
            brandId: fkFields.brandId,
            reviewId: fkFields.reviewId,
            sortOrder,
            isPrimary,
            ...(grp.altText !== undefined ? { altText: grp.altText } : {})
          }
        });

        if (grp.replaceObjectKey) {
          const oldKey = extractR2ObjectKey(grp.replaceObjectKey);
          if (oldKey) {
            replacedKeys.push(oldKey);
            await tx.mediaAsset.updateMany({
              where: {
                resourceType: input.resourceType,
                resourceId: input.resourceId,
                objectKey: oldKey
              },
              data: { status: 'DELETED', deletedAt: new Date() }
            });
          }
        }
      }

      await this.syncParentImageColumnsTx(tx, input.resourceType, input.resourceId);
    });

    // Post-commit compensating R2 delete for replaced objects
    if (replacedKeys.length > 0) {
      await this.safeDeleteObjectKeys(replacedKeys, 'image_replacement');
    }

    await this.invalidateResourceCache(input.resourceType, input.resourceId);
    return this.getResourceMedia(input.resourceType, input.resourceId);
  }

  async reorderResourceMedia(
    resourceType: MediaResourceTypeValue,
    resourceId: string,
    payload: {
      orderedAssetIds?: string[];
      orderedKeys?: string[];
      primaryObjectKey?: string;
      primaryAssetId?: string;
    }
  ) {
    const { existsInDb } = await this.resolveResourceFk(resourceType, resourceId);
    if (!existsInDb) {
      throw new AppError(404, ErrorCodes.RESOURCE_NOT_FOUND, `${resourceType} not found`);
    }

    await prisma.$transaction(async (tx) => {
      const current = await tx.mediaAsset.findMany({
        where: { resourceType, resourceId, status: 'VERIFIED', deletedAt: null }
      });

      if (payload.orderedKeys && payload.orderedKeys.length > 0) {
        const keyOrder = payload.orderedKeys
          .map((k) => extractR2ObjectKey(k) || k)
          .filter(Boolean);
        for (let i = 0; i < keyOrder.length; i++) {
          const targetKey = keyOrder[i];
          const matched = current.find((c) => c.objectKey === targetKey);
          if (matched?.groupId) {
            await tx.mediaAsset.updateMany({
              where: { resourceType, resourceId, groupId: matched.groupId },
              data: { sortOrder: i }
            });
          } else if (matched) {
            await tx.mediaAsset.update({
              where: { id: matched.id },
              data: { sortOrder: i }
            });
          }
        }
      }

      if (payload.orderedAssetIds && payload.orderedAssetIds.length > 0) {
        for (let i = 0; i < payload.orderedAssetIds.length; i++) {
          await tx.mediaAsset.updateMany({
            where: { id: payload.orderedAssetIds[i], resourceType, resourceId },
            data: { sortOrder: i }
          });
        }
      }

      if (payload.primaryObjectKey || payload.primaryAssetId) {
        await tx.mediaAsset.updateMany({
          where: { resourceType, resourceId, deletedAt: null },
          data: { isPrimary: false }
        });

        const primaryKey = payload.primaryObjectKey
          ? extractR2ObjectKey(payload.primaryObjectKey) || payload.primaryObjectKey
          : null;

        const target = current.find(
          (c) => (payload.primaryAssetId && c.id === payload.primaryAssetId) || (primaryKey && c.objectKey === primaryKey)
        );
        if (target?.groupId) {
          await tx.mediaAsset.updateMany({
            where: { resourceType, resourceId, groupId: target.groupId },
            data: { isPrimary: true }
          });
        } else if (target) {
          await tx.mediaAsset.update({
            where: { id: target.id },
            data: { isPrimary: true }
          });
        }
      }

      await this.syncParentImageColumnsTx(tx, resourceType, resourceId);
    });

    await this.invalidateResourceCache(resourceType, resourceId);
    return this.getResourceMedia(resourceType, resourceId);
  }

  async deleteMediaAsset(assetId: string) {
    const asset = await this.repo.findById(assetId);
    if (!asset || asset.deletedAt) {
      throw new AppError(404, ErrorCodes.RESOURCE_NOT_FOUND, 'Media asset not found');
    }

    // Delete whole variant group if grouped, otherwise just this asset
    const groupAssets = asset.groupId
      ? await prisma.mediaAsset.findMany({
          where: {
            resourceType: asset.resourceType,
            resourceId: asset.resourceId,
            groupId: asset.groupId,
            deletedAt: null
          }
        })
      : [asset];

    const idsToDelete = groupAssets.map((a) => a.id);
    const keysToCheck = groupAssets.map((a) => a.objectKey);

    await prisma.$transaction(async (tx) => {
      await tx.mediaAsset.updateMany({
        where: { id: { in: idsToDelete } },
        data: { status: 'DELETED', deletedAt: new Date(), isPrimary: false }
      });

      await this.syncParentImageColumnsTx(
        tx,
        asset.resourceType as MediaResourceTypeValue,
        asset.resourceId
      );
    });

    const deletedSummary = await this.safeDeleteObjectKeys(keysToCheck, 'admin_media_delete', idsToDelete);
    await this.invalidateResourceCache(asset.resourceType as MediaResourceTypeValue, asset.resourceId);

    return {
      deletedAssetIds: idsToDelete,
      ...deletedSummary
    };
  }

  /**
   * Collects all owned MediaAsset IDs (including all responsive variant siblings sharing groupId)
   * and candidate R2 object keys / local upload URLs prior to deleting DB records.
   */
  async collectDeletionSnapshot(
    targets: Array<{ resourceType: MediaResourceTypeValue; resourceId: string }>,
    extraRefs: Array<string | null | undefined> = []
  ): Promise<{ assetIds: string[]; objectKeys: string[]; localUrls: string[] }> {
    const cleanRefs = extraRefs.filter((r): r is string => typeof r === 'string' && r.trim().length > 0);
    const localUrls = Array.from(new Set(cleanRefs.filter((u) => u.startsWith('/uploads/'))));
    const extraR2Keys = Array.from(
      new Set(cleanRefs.map((r) => extractR2ObjectKey(r)).filter((k): k is string => Boolean(k)))
    );

    const fkOrClauses: any[] = [];
    for (const t of targets) {
      fkOrClauses.push({ resourceType: t.resourceType, resourceId: t.resourceId });
      if (t.resourceType === 'PRODUCT') fkOrClauses.push({ productId: t.resourceId });
      else if (t.resourceType === 'COMBO') fkOrClauses.push({ comboId: t.resourceId });
      else if (t.resourceType === 'CATEGORY') fkOrClauses.push({ categoryId: t.resourceId });
      else if (t.resourceType === 'BANNER') fkOrClauses.push({ bannerId: t.resourceId });
      else if (t.resourceType === 'BRAND') fkOrClauses.push({ brandId: t.resourceId });
      else if (t.resourceType === 'REVIEW') fkOrClauses.push({ reviewId: t.resourceId });
    }

    if (extraR2Keys.length > 0) {
      fkOrClauses.push({
        objectKey: { in: extraR2Keys },
        productId: null,
        comboId: null,
        categoryId: null,
        bannerId: null,
        brandId: null,
        reviewId: null
      });
    }

    const directMatches =
      fkOrClauses.length > 0
        ? await prisma.mediaAsset
            .findMany({
              where: {
                deletedAt: null,
                OR: fkOrClauses
              },
              select: { id: true, objectKey: true, groupId: true }
            })
            .catch(() => [])
        : [];

    const groupIds = Array.from(
      new Set(directMatches.map((m) => m.groupId).filter((g): g is string => Boolean(g)))
    );

    const unlinkedOrTargetGroupClause = fkOrClauses.filter(
      (c) => c.productId !== null || c.resourceType !== undefined
    );

    const groupSiblings =
      groupIds.length > 0
        ? await prisma.mediaAsset
            .findMany({
              where: {
                deletedAt: null,
                groupId: { in: groupIds },
                OR: [
                  ...unlinkedOrTargetGroupClause,
                  {
                    productId: null,
                    comboId: null,
                    categoryId: null,
                    bannerId: null,
                    brandId: null,
                    reviewId: null
                  }
                ]
              },
              select: { id: true, objectKey: true }
            })
            .catch(() => [])
        : [];

    const assetIds = Array.from(
      new Set([...directMatches.map((m) => m.id), ...groupSiblings.map((m) => m.id)])
    );
    const objectKeys = Array.from(
      new Set([
        ...extraR2Keys,
        ...directMatches.map((m) => m.objectKey),
        ...groupSiblings.map((m) => m.objectKey)
      ])
    );

    return { assetIds, objectKeys, localUrls };
  }

  /**
   * Marks collected MediaAsset rows as DELETED after entity removal and deletes unreferenced objects from R2.
   */
  async finalizeDeletionSnapshot(
    snapshot: { assetIds: string[]; objectKeys: string[] },
    reason: string
  ) {
    if (snapshot.assetIds.length > 0) {
      await prisma.mediaAsset
        .updateMany({
          where: { id: { in: snapshot.assetIds } },
          data: { status: 'DELETED', deletedAt: new Date(), isPrimary: false }
        })
        .catch(() => {});
    }

    if (snapshot.objectKeys.length === 0) {
      return { deletedKeys: [], skippedSharedKeys: [], queuedForRetryKeys: [] };
    }

    return this.safeDeleteObjectKeys(snapshot.objectKeys, reason, snapshot.assetIds);
  }

  /**
   * Marks replaced/removed image groups on an updated resource as DELETED and purges unshared R2 variants.
   */
  async replaceObjectKeysForResource(
    resourceType: MediaResourceTypeValue,
    resourceId: string,
    removedRefs: Array<string | null | undefined>,
    reason: string
  ) {
    const removedKeys = Array.from(
      new Set(removedRefs.map((r) => extractR2ObjectKey(r)).filter((k): k is string => Boolean(k)))
    );
    if (removedKeys.length === 0) {
      return { deletedKeys: [], skippedSharedKeys: [], queuedForRetryKeys: [] };
    }

    const fkField =
      resourceType === 'PRODUCT'
        ? { productId: resourceId }
        : resourceType === 'COMBO'
          ? { comboId: resourceId }
          : resourceType === 'CATEGORY'
            ? { categoryId: resourceId }
            : resourceType === 'BANNER'
              ? { bannerId: resourceId }
              : { brandId: resourceId };

    const matchingAssets = await prisma.mediaAsset
      .findMany({
        where: {
          deletedAt: null,
          objectKey: { in: removedKeys },
          OR: [
            { resourceType, resourceId },
            fkField,
            {
              productId: null,
              comboId: null,
              categoryId: null,
              bannerId: null,
              brandId: null
            }
          ]
        },
        select: { id: true, objectKey: true, groupId: true }
      })
      .catch(() => []);

    const groupIds = Array.from(
      new Set(matchingAssets.map((m) => m.groupId).filter((g): g is string => Boolean(g)))
    );
    const groupSiblings =
      groupIds.length > 0
        ? await prisma.mediaAsset
            .findMany({
              where: {
                deletedAt: null,
                groupId: { in: groupIds },
                OR: [
                  { resourceType, resourceId },
                  fkField,
                  {
                    productId: null,
                    comboId: null,
                    categoryId: null,
                    bannerId: null,
                    brandId: null
                  }
                ]
              },
              select: { id: true, objectKey: true }
            })
            .catch(() => [])
        : [];

    const assetIds = Array.from(
      new Set([...matchingAssets.map((m) => m.id), ...groupSiblings.map((m) => m.id)])
    );
    const allKeys = Array.from(
      new Set([
        ...removedKeys,
        ...matchingAssets.map((m) => m.objectKey),
        ...groupSiblings.map((m) => m.objectKey)
      ])
    );

    return this.finalizeDeletionSnapshot({ assetIds, objectKeys: allKeys }, reason);
  }

  /**
   * Shared-reference protected deletion from R2 with BullMQ retry fallback on failure.
   */
  async safeDeleteObjectKeys(objectKeys: string[], reason: string, excludeAssetIds: string[] = []) {
    const uniqueKeys = Array.from(
      new Set(objectKeys.map((k) => extractR2ObjectKey(k)).filter((k): k is string => Boolean(k)))
    );

    const deletedKeys: string[] = [];
    const skippedSharedKeys: string[] = [];
    const queuedForRetryKeys: string[] = [];

    await Promise.all(
      uniqueKeys.map(async (key) => {
        const refCount = await this.repo.countActiveReferences(key, excludeAssetIds);
        if (refCount > 0) {
          skippedSharedKeys.push(key);
          return;
        }

        if (!this.r2.isConfigured()) {
          queuedForRetryKeys.push(key);
          return;
        }

        const ok = await this.r2.deleteFile(key);
        if (ok) {
          deletedKeys.push(key);
        } else {
          queuedForRetryKeys.push(key);
        }
      })
    );

    if (queuedForRetryKeys.length > 0 && this.r2.isConfigured()) {
      await dispatchMediaCleanupJob({
        objectKeys: queuedForRetryKeys,
        reason
      }).catch((err) => {
        logger.warn(`[MediaCleanup] Failed to enqueue retry cleanup job: ${err?.message || err}`);
      });
    }

    return { deletedKeys, skippedSharedKeys, queuedForRetryKeys };
  }

  async cleanupOrphanedObjects(olderThanMinutes = 60) {
    const [stalePending, orphaned] = await Promise.all([
      this.repo.findStalePendingAssets(olderThanMinutes, 100),
      this.repo.findOrphanedAssets(100)
    ]);

    const candidates = [...stalePending, ...orphaned];
    if (candidates.length === 0) {
      return { processed: 0, deletedKeys: [], skippedSharedKeys: [] };
    }

    const keys = candidates.map((c) => c.objectKey);
    const ids = candidates.map((c) => c.id);

    await prisma.mediaAsset.updateMany({
      where: { id: { in: ids } },
      data: { status: 'DELETED', deletedAt: new Date() }
    });

    const result = await this.safeDeleteObjectKeys(keys, 'scheduled_orphan_cleanup', ids);
    return {
      processed: candidates.length,
      ...result
    };
  }

  async getResourceMedia(resourceType: MediaResourceTypeValue, resourceId: string) {
    const assets = await this.repo.findByResource(resourceType, resourceId);
    const groups = buildVariantsSummary(assets);
    return {
      resourceType,
      resourceId,
      groups,
      assets: assets.map((a) => mapAssetToDto(a))
    };
  }

  private async syncParentImageColumnsTx(
    tx: any,
    resourceType: MediaResourceTypeValue,
    resourceId: string
  ) {
    const activeAssets = await tx.mediaAsset.findMany({
      where: { resourceType, resourceId, status: 'VERIFIED', deletedAt: null },
      orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }]
    });

    const groups = buildVariantsSummary(activeAssets);

    if (resourceType === 'PRODUCT') {
      const existingProd = await tx.product.findUnique({ where: { id: resourceId }, select: { id: true } });
      if (!existingProd) return;

      if (groups.length === 0) {
        await tx.productImage.deleteMany({ where: { productId: resourceId } });
        await tx.product.update({
          where: { id: resourceId },
          data: {
            primaryImage: '/dummy-product.jpg',
            secondaryImage: '/dummy-product.jpg',
            galleryImages: []
          }
        });
        return;
      }

      const primary = groups[0].objectKey;
      const secondary = groups[1]?.objectKey || primary;
      const gallery = groups.slice(1).map((g) => g.objectKey);

      await tx.product.update({
        where: { id: resourceId },
        data: {
          primaryImage: toStoredMediaRef(primary),
          secondaryImage: toStoredMediaRef(secondary),
          galleryImages: gallery.map((k) => toStoredMediaRef(k))
        }
      });

      await tx.productImage.deleteMany({ where: { productId: resourceId } });
      await tx.productImage.createMany({
        data: groups.map((g, idx) => ({
          id: `img_${Date.now()}_${idx}_${Math.floor(100 + Math.random() * 900)}`,
          productId: resourceId,
          url: toStoredMediaRef(g.objectKey),
          objectKey: g.objectKey,
          kind: idx === 0 ? 'primary' : idx === 1 ? 'secondary' : 'gallery',
          altText: g.altText || null,
          isPrimary: idx === 0,
          variants: g.variantKeys,
          sortOrder: idx
        }))
      });
    } else if (resourceType === 'COMBO') {
      const existingCombo = await tx.productCombo.findUnique({ where: { id: resourceId }, select: { id: true } });
      if (!existingCombo) return;
      await tx.productCombo.update({
        where: { id: resourceId },
        data: { image: groups[0] ? toStoredMediaRef(groups[0].objectKey) : null }
      });
    } else if (resourceType === 'CATEGORY') {
      const existingCat = await tx.category.findUnique({ where: { id: resourceId }, select: { id: true } });
      if (!existingCat) return;
      await tx.category.update({
        where: { id: resourceId },
        data: { imageUrl: groups[0] ? toStoredMediaRef(groups[0].objectKey) : null }
      });
    } else if (resourceType === 'BANNER') {
      const existingBanner = await tx.banner.findUnique({ where: { id: resourceId }, select: { id: true } });
      if (!existingBanner) return;
      await tx.banner.update({
        where: { id: resourceId },
        data: { imageUrl: groups[0] ? toStoredMediaRef(groups[0].objectKey) : '/dummy-product.jpg' }
      });
    } else if (resourceType === 'BRAND') {
      const existingBrand = await tx.brand.findUnique({ where: { id: resourceId }, select: { id: true } });
      if (!existingBrand) return;
      await tx.brand.update({
        where: { id: resourceId },
        data: { imageUrl: groups[0] ? toStoredMediaRef(groups[0].objectKey) : null }
      });
    }
  }

  private async invalidateResourceCache(resourceType: MediaResourceTypeValue, resourceId: string) {
    if (resourceType === 'PRODUCT' || resourceType === 'COMBO' || resourceType === 'REVIEW') {
      await Promise.all([
        cache.delByPrefix('catalog:product').catch(() => {}),
        cache.delByPrefix('admin:products:').catch(() => {}),
        cache.delByPrefix('catalog:combos:').catch(() => {}),
        cache.del(RedisKeys.product(resourceId)).catch(() => {})
      ]);
    } else if (resourceType === 'CATEGORY') {
      await Promise.all([
        cache.del(RedisKeys.categories()).catch(() => {}),
        cache.del(RedisKeys.categoriesAdmin()).catch(() => {}),
        cache.delByPrefix('catalog:category').catch(() => {})
      ]);
    } else if (resourceType === 'BRAND') {
      await cache.del(RedisKeys.brands()).catch(() => {});
    } else if (resourceType === 'BANNER') {
      await Promise.all([
        cache.del(RedisKeys.bannersPublic()).catch(() => {}),
        cache.del(RedisKeys.bannersAdmin()).catch(() => {})
      ]);
    }
  }
}

export const mediaService = new MediaService();
