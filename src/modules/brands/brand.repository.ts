import { prisma } from '../../infrastructure/database/prisma.js';
import { store } from '../../db/store.js';
import { Brand } from './brand.types.js';
import {
  extractR2ObjectKey,
  resolvePublicMediaUrl,
  resolveResponsiveSrcSet,
  toStoredMediaRef
} from '../../infrastructure/storage/media-url.js';
import { processImagePayload } from '../../common/utils/image-processor.js';
import { mediaService } from '../media/media.service.js';

export class BrandRepository {
  async findAll(): Promise<Brand[]> {
    try {
      const items = await prisma.brand.findMany({
        orderBy: { name: 'asc' }
      });

      const brandIdsWithImages = items
        .filter((b) => Boolean(extractR2ObjectKey(b.imageUrl)))
        .map((b) => b.id);
      const assets = brandIdsWithImages.length
        ? await prisma.mediaAsset
            .findMany({
              where: {
                resourceType: 'BRAND',
                resourceId: { in: brandIdsWithImages },
                status: 'VERIFIED',
                deletedAt: null
              },
              orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }]
            })
            .catch(() => [])
        : [];

      const assetsByBrand = new Map<string, any[]>();
      for (const a of assets) {
        const list = assetsByBrand.get(a.resourceId) || [];
        list.push(a);
        assetsByBrand.set(a.resourceId, list);
      }

      return items.map((b: any) => {
        const brandAssets = assetsByBrand.get(b.id) || [];
        const srcSet = resolveResponsiveSrcSet(brandAssets);
        return {
          id: b.id,
          name: b.name,
          slug: b.slug,
          imageKey: extractR2ObjectKey(b.imageUrl),
          imageUrl: b.imageUrl ? resolvePublicMediaUrl(b.imageUrl) : null,
          ...(srcSet ? { srcSet } : {}),
          createdAt: b.createdAt ? new Date(b.createdAt).toISOString() : undefined,
          updatedAt: b.updatedAt ? new Date(b.updatedAt).toISOString() : undefined
        };
      });
    } catch {
      const brandsSet = new Set<string>();
      store.products.forEach((p) => {
        if (p.brand) brandsSet.add(p.brand);
      });
      return Array.from(brandsSet).map((name, index) => ({
        id: `brand_${index + 1}`,
        name,
        slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        imageUrl: null
      }));
    }
  }

  async findById(id: string): Promise<Brand | null> {
    try {
      const b = await prisma.brand.findFirst({
        where: { OR: [{ id }, { slug: id }] }
      });
      if (!b) return null;
      return {
        id: b.id,
        name: b.name,
        slug: b.slug,
        imageKey: extractR2ObjectKey(b.imageUrl),
        imageUrl: b.imageUrl ? resolvePublicMediaUrl(b.imageUrl) : null,
        createdAt: b.createdAt.toISOString(),
        updatedAt: b.updatedAt.toISOString()
      };
    } catch {
      return null;
    }
  }

  async create(data: { id?: string; name: string; slug?: string; imageUrl?: string | null }): Promise<Brand> {
    const rawSlug = (data.slug || data.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    let slug = rawSlug;
    const existing = await prisma.brand.findUnique({ where: { slug } }).catch(() => null);
    if (existing) {
      slug = `${rawSlug}-${Math.floor(100 + Math.random() * 900)}`;
    }

    const id = data.id || `brand_${slug.replace(/-/g, '_')}_${Date.now().toString().slice(-4)}`;
    let storedImage = data.imageUrl ? toStoredMediaRef(data.imageUrl) : null;
    if (storedImage && (storedImage.startsWith('data:image/') || storedImage.includes(';base64,'))) {
      storedImage = await processImagePayload(storedImage, `brand-${slug}`, 'brands', id);
    }

    const created = await prisma.brand.create({
      data: {
        id,
        name: data.name.trim(),
        slug,
        imageUrl: storedImage
      }
    });

    if (storedImage) {
      await mediaService.linkVerifiedAssetsToResource('BRAND', created.id, [storedImage]).catch(() => {});
    }

    return {
      id: created.id,
      name: created.name,
      slug: created.slug,
      imageKey: extractR2ObjectKey(created.imageUrl),
      imageUrl: created.imageUrl ? resolvePublicMediaUrl(created.imageUrl) : null,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString()
    };
  }

  async update(id: string, data: { name?: string; slug?: string; imageUrl?: string | null }): Promise<Brand> {
    const existing = await prisma.brand.findUnique({ where: { id } });
    if (!existing) {
      throw new Error('Brand not found');
    }

    const updateData: any = {};
    if (data.name !== undefined) updateData.name = data.name.trim();
    if (data.slug !== undefined) {
      updateData.slug = data.slug.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    }

    let oldImageToCheck: string | null = null;
    if (data.imageUrl !== undefined) {
      let storedImage = data.imageUrl ? toStoredMediaRef(data.imageUrl) : null;
      if (storedImage && (storedImage.startsWith('data:image/') || storedImage.includes(';base64,'))) {
        storedImage = await processImagePayload(storedImage, `brand-${id}`, 'brands', id);
      }
      if (existing.imageUrl && existing.imageUrl !== storedImage) {
        oldImageToCheck = existing.imageUrl;
      }
      updateData.imageUrl = storedImage;
    }

    const updated = await prisma.brand.update({
      where: { id },
      data: updateData
    });

    if (updated.imageUrl) {
      await mediaService.linkVerifiedAssetsToResource('BRAND', updated.id, [updated.imageUrl]).catch(() => {});
    }
    if (oldImageToCheck) {
      await mediaService
        .replaceObjectKeysForResource('BRAND', updated.id, [oldImageToCheck], 'brand_image_replaced')
        .catch(() => {});
    }

    return {
      id: updated.id,
      name: updated.name,
      slug: updated.slug,
      imageKey: extractR2ObjectKey(updated.imageUrl),
      imageUrl: updated.imageUrl ? resolvePublicMediaUrl(updated.imageUrl) : null,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString()
    };
  }

  async delete(id: string): Promise<{ success: boolean }> {
    const existing = await prisma.brand.findUnique({
      where: { id },
      include: { mediaAssets: { where: { deletedAt: null } } }
    });
    if (!existing) {
      throw new Error('Brand not found');
    }

    const keysToDelete = [
      existing.imageUrl,
      ...existing.mediaAssets.map((m) => m.objectKey)
    ].filter((v): v is string => Boolean(v));
    const mediaSnapshot = await mediaService
      .collectDeletionSnapshot([{ resourceType: 'BRAND', resourceId: id }], keysToDelete)
      .catch(() => ({ assetIds: [], objectKeys: keysToDelete, localUrls: [] }));

    await prisma.product.updateMany({ where: { brandId: id }, data: { brandId: null } });
    await prisma.brand.delete({ where: { id } });

    await mediaService.finalizeDeletionSnapshot(mediaSnapshot, 'brand_deleted').catch(() => {});

    return { success: true };
  }
}
