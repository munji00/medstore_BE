import { prisma } from '../../infrastructure/database/prisma.js';
import { extractR2ObjectKey } from '../../infrastructure/storage/media-url.js';
import { MediaResourceTypeValue, MediaUploadStatusValue } from './media.types.js';

export class MediaRepository {
  async findById(id: string) {
    return prisma.mediaAsset.findUnique({ where: { id } });
  }

  async findByIds(ids: string[]) {
    return prisma.mediaAsset.findMany({ where: { id: { in: ids } } });
  }

  async findByObjectKey(objectKey: string) {
    return prisma.mediaAsset.findUnique({ where: { objectKey } });
  }

  async findByResource(resourceType: MediaResourceTypeValue, resourceId: string, includePending = false) {
    return prisma.mediaAsset.findMany({
      where: {
        resourceType,
        resourceId,
        deletedAt: null,
        status: includePending ? { in: ['PENDING', 'VERIFIED'] } : 'VERIFIED'
      },
      orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }]
    });
  }

  async findVerifiedByResources(resourceType: MediaResourceTypeValue, resourceIds: string[]) {
    if (resourceIds.length === 0) return [];
    return prisma.mediaAsset.findMany({
      where: {
        resourceType,
        resourceId: { in: resourceIds },
        deletedAt: null,
        status: 'VERIFIED'
      },
      orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }]
    });
  }

  async createPendingAssets(
    rows: Array<{
      id: string;
      groupId?: string | null;
      resourceType: MediaResourceTypeValue;
      resourceId: string;
      objectKey: string;
      format: string;
      mimeType: string;
      fileSize: number;
      width?: number | null;
      height?: number | null;
      variant: string;
      altText?: string | null;
      sortOrder: number;
      isPrimary: boolean;
      fkFields?: Record<string, string | null>;
    }>
  ) {
    await prisma.mediaAsset.createMany({
      data: rows.map((r) => ({
        id: r.id,
        groupId: r.groupId || null,
        resourceType: r.resourceType,
        resourceId: r.resourceId,
        productId: r.fkFields?.productId || null,
        comboId: r.fkFields?.comboId || null,
        categoryId: r.fkFields?.categoryId || null,
        bannerId: r.fkFields?.bannerId || null,
        brandId: r.fkFields?.brandId || null,
        reviewId: r.fkFields?.reviewId || null,
        objectKey: r.objectKey,
        format: r.format,
        mimeType: r.mimeType,
        fileSize: r.fileSize,
        width: r.width ?? null,
        height: r.height ?? null,
        variant: r.variant,
        altText: r.altText || null,
        sortOrder: r.sortOrder,
        isPrimary: r.isPrimary,
        status: 'PENDING'
      })),
      skipDuplicates: true
    });
    return rows;
  }

  async updateVerifiedBatch(
    updates: Array<{
      id: string;
      fileSize?: number;
      mimeType?: string;
      format?: string;
      width?: number | null;
      height?: number | null;
    }>
  ) {
    const now = new Date();
    return prisma.$transaction(
      updates.map((u) =>
        prisma.mediaAsset.update({
          where: { id: u.id },
          data: {
            status: 'VERIFIED',
            verifiedAt: now,
            deletedAt: null,
            ...(u.fileSize !== undefined ? { fileSize: u.fileSize } : {}),
            ...(u.mimeType !== undefined ? { mimeType: u.mimeType } : {}),
            ...(u.format !== undefined ? { format: u.format } : {}),
            ...(u.width !== undefined ? { width: u.width } : {}),
            ...(u.height !== undefined ? { height: u.height } : {})
          }
        })
      )
    );
  }

  async createVerifiedAsset(row: {
    id?: string;
    groupId?: string | null;
    resourceType: MediaResourceTypeValue;
    resourceId: string;
    objectKey: string;
    format: string;
    mimeType: string;
    fileSize: number;
    width?: number | null;
    height?: number | null;
    variant: string;
    altText?: string | null;
    sortOrder?: number;
    isPrimary?: boolean;
    fkFields?: Record<string, string | null>;
  }) {
    return prisma.mediaAsset.upsert({
      where: { objectKey: row.objectKey },
      create: {
        id: row.id,
        groupId: row.groupId || null,
        resourceType: row.resourceType,
        resourceId: row.resourceId,
        productId: row.fkFields?.productId || null,
        comboId: row.fkFields?.comboId || null,
        categoryId: row.fkFields?.categoryId || null,
        bannerId: row.fkFields?.bannerId || null,
        brandId: row.fkFields?.brandId || null,
        reviewId: row.fkFields?.reviewId || null,
        objectKey: row.objectKey,
        format: row.format,
        mimeType: row.mimeType,
        fileSize: row.fileSize,
        width: row.width ?? null,
        height: row.height ?? null,
        variant: row.variant,
        altText: row.altText || null,
        sortOrder: row.sortOrder ?? 0,
        isPrimary: !!row.isPrimary,
        status: 'VERIFIED',
        verifiedAt: new Date()
      },
      update: {
        format: row.format,
        mimeType: row.mimeType,
        fileSize: row.fileSize,
        width: row.width ?? null,
        height: row.height ?? null,
        status: 'VERIFIED',
        verifiedAt: new Date(),
        deletedAt: null
      }
    });
  }

  async updateStatus(
    id: string,
    status: MediaUploadStatusValue,
    extra?: {
      fileSize?: number;
      mimeType?: string;
      format?: string;
      width?: number | null;
      height?: number | null;
    }
  ) {
    return prisma.mediaAsset.update({
      where: { id },
      data: {
        status,
        ...(status === 'VERIFIED' ? { verifiedAt: new Date(), deletedAt: null } : {}),
        ...(status === 'DELETED' ? { deletedAt: new Date() } : {}),
        ...(extra?.fileSize !== undefined ? { fileSize: extra.fileSize } : {}),
        ...(extra?.mimeType !== undefined ? { mimeType: extra.mimeType } : {}),
        ...(extra?.format !== undefined ? { format: extra.format } : {}),
        ...(extra?.width !== undefined ? { width: extra.width } : {}),
        ...(extra?.height !== undefined ? { height: extra.height } : {})
      }
    });
  }

  /**
   * Checks if any active database record still references this objectKey
   * (used to prevent deleting shared R2 objects).
   */
  async countActiveReferences(objectKey: string, excludeAssetIds: string[] = []): Promise<number> {
    const normalized = extractR2ObjectKey(objectKey) || objectKey.trim().replace(/^\/+/, '');
    if (!normalized) return 0;

    const candidateForms = Array.from(new Set([normalized, `/${normalized}`]));

    const [
      assetRefs,
      productPrimaryOrSecondaryRefs,
      productGalleryRefs,
      productImageRefs,
      comboRefs,
      categoryRefs,
      bannerRefs,
      brandRefs,
      reviewRefs
    ] = await Promise.all([
      prisma.mediaAsset.count({
        where: {
          objectKey: normalized,
          deletedAt: null,
          status: { in: ['PENDING', 'VERIFIED'] },
          ...(excludeAssetIds.length > 0 ? { id: { notIn: excludeAssetIds } } : {})
        }
      }),
      prisma.product.count({
        where: {
          OR: [
            { primaryImage: { in: candidateForms } },
            { secondaryImage: { in: candidateForms } }
          ]
        }
      }),
      prisma.product.count({
        where: {
          OR: [
            { galleryImages: { hasSome: candidateForms } },
            { bottomImages: { hasSome: candidateForms } }
          ]
        }
      }),
      prisma.productImage.count({
        where: {
          OR: [{ objectKey: normalized }, { url: { in: candidateForms } }]
        }
      }),
      prisma.productCombo.count({
        where: { image: { in: candidateForms } }
      }),
      prisma.category.count({
        where: { imageUrl: { in: candidateForms } }
      }),
      prisma.banner.count({
        where: { imageUrl: { in: candidateForms } }
      }),
      prisma.brand.count({
        where: { imageUrl: { in: candidateForms } }
      }),
      prisma.review.count({
        where: { images: { hasSome: candidateForms } }
      })
    ]);

    return (
      assetRefs +
      productPrimaryOrSecondaryRefs +
      productGalleryRefs +
      productImageRefs +
      comboRefs +
      categoryRefs +
      bannerRefs +
      brandRefs +
      reviewRefs
    );
  }

  async findStalePendingAssets(olderThanMinutes = 60, limit = 100) {
    const cutoff = new Date(Date.now() - olderThanMinutes * 60 * 1000);
    return prisma.mediaAsset.findMany({
      where: {
        status: 'PENDING',
        createdAt: { lt: cutoff }
      },
      take: limit,
      orderBy: { createdAt: 'asc' }
    });
  }

  async findOrphanedAssets(limit = 100) {
    const cutoff = new Date(Date.now() - 60 * 60 * 1000);
    return prisma.mediaAsset.findMany({
      where: {
        OR: [
          { status: 'FAILED' },
          { status: 'DELETED', deletedAt: { not: null } },
          {
            status: 'VERIFIED',
            updatedAt: { lt: cutoff },
            productId: null,
            comboId: null,
            categoryId: null,
            bannerId: null,
            brandId: null,
            reviewId: null
          }
        ]
      },
      take: limit,
      orderBy: { updatedAt: 'asc' }
    });
  }
}
