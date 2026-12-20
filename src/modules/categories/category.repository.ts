import { prisma } from '../../infrastructure/database/prisma.js';
import { store } from '../../db/store.js';
import { Category } from './category.types.js';
import { processImagePayload } from '../../common/utils/image-processor.js';
import {
  extractR2ObjectKey,
  resolvePublicMediaUrl,
  resolveResponsiveSrcSet,
  toStoredMediaRef
} from '../../infrastructure/storage/media-url.js';
import { mediaService } from '../media/media.service.js';

export class CategoryRepository {
  async findAll(includeHidden = false): Promise<Category[]> {
    try {
      const where = includeHidden ? {} : { isActive: true };
      const productCountInclude = includeHidden
        ? { _count: { select: { products: true } } }
        : { _count: { select: { products: { where: { status: { equals: 'Published', mode: 'insensitive' as const } } } } } };
      const items = await prisma.category.findMany({
        where,
        include: productCountInclude,
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }]
      });
      const catIdsWithImages = items
        .filter((c: any) => Boolean(extractR2ObjectKey(c.imageUrl)))
        .map((c: any) => c.id);
      const assets = catIdsWithImages.length
        ? await prisma.mediaAsset
            .findMany({
              where: { resourceType: 'CATEGORY', resourceId: { in: catIdsWithImages }, status: 'VERIFIED', deletedAt: null }
            })
            .catch(() => [])
        : [];
      const assetsByCat = new Map<string, any[]>();
      for (const a of assets) {
        const list = assetsByCat.get(a.resourceId) || [];
        list.push(a);
        assetsByCat.set(a.resourceId, list);
      }
      return items.map((c: any) => {
        const catAssets = assetsByCat.get(c.id) || [];
        const srcSet = resolveResponsiveSrcSet(catAssets);
        return {
          id: c.id,
          name: c.name,
          slug: c.slug,
          description: c.description || null,
          imageKey: extractR2ObjectKey(c.imageUrl),
          imageUrl: c.imageUrl ? resolvePublicMediaUrl(c.imageUrl) : null,
          ...(srcSet ? { srcSet } : {}),
          parentId: c.parentId || null,
          sortOrder: c.sortOrder ?? 0,
          isActive: c.isActive ?? true,
          count: c._count?.products || 0,
          productsCount: c._count?.products || 0,
          createdAt: c.createdAt ? new Date(c.createdAt).toISOString() : undefined,
          updatedAt: c.updatedAt ? new Date(c.updatedAt).toISOString() : undefined
        };
      });
    } catch (e: any) {
      console.error('Error in CategoryRepository.findAll:', e.message);
      return [];
    }
  }

  async findById(id: string): Promise<any | null> {
    try {
      const cat = await prisma.category.findFirst({
        where: { OR: [{ id }, { slug: id }] },
        include: {
          _count: { select: { products: true } },
          products: {
            select: {
              id: true,
              name: true,
              slug: true,
              sku: true,
              price: true,
              mrp: true,
              primaryImage: true,
              stock: true,
              status: true
            }
          }
        }
      });
      if (!cat) return null;
      return {
        id: cat.id,
        name: cat.name,
        slug: cat.slug,
        description: cat.description || null,
        imageKey: extractR2ObjectKey(cat.imageUrl),
        imageUrl: cat.imageUrl ? resolvePublicMediaUrl(cat.imageUrl) : null,
        parentId: cat.parentId || null,
        sortOrder: cat.sortOrder ?? 0,
        isActive: cat.isActive ?? true,
        count: cat._count?.products || 0,
        productsCount: cat._count?.products || 0,
        products: (cat.products || []).map((p: any) => ({
          ...p,
          primaryImage: resolvePublicMediaUrl(p.primaryImage)
        })),
        createdAt: cat.createdAt ? new Date(cat.createdAt).toISOString() : undefined,
        updatedAt: cat.updatedAt ? new Date(cat.updatedAt).toISOString() : undefined
      };
    } catch (e: any) {
      console.error('Error in CategoryRepository.findById:', e.message);
      return null;
    }
  }

  async create(data: {
    name: string;
    slug?: string;
    description?: string | null;
    imageUrl?: string | null;
    parentId?: string | null;
    sortOrder?: number;
    isActive?: boolean;
  }): Promise<Category> {
    const rawSlug = (data.slug || data.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    let slug = rawSlug;

    // Check slug collision
    try {
      const existing = await prisma.category.findUnique({ where: { slug } });
      if (existing) {
        slug = `${rawSlug}-${Math.floor(100 + Math.random() * 900)}`;
      }
    } catch { }

    const id = (data as any).id || `cat_${slug.replace(/-/g, '_')}_${Date.now().toString().slice(-4)}`;

    try {
      let catImage = data.imageUrl ? toStoredMediaRef(data.imageUrl) : null;
      if (catImage && (catImage.startsWith('data:image/') || catImage.includes(';base64,'))) {
        catImage = await processImagePayload(catImage, `category-${slug}`, 'categories', id);
      }

      const created = await prisma.category.create({
        data: {
          id,
          name: data.name,
          slug,
          description: data.description || null,
          imageUrl: catImage,
          parentId: data.parentId || null,
          sortOrder: Number(data.sortOrder) || 0,
          isActive: data.isActive !== undefined ? Boolean(data.isActive) : true
        },
        include: { _count: { select: { products: true } } }
      });

      if (catImage) {
        await mediaService.linkVerifiedAssetsToResource('CATEGORY', created.id, [catImage]).catch(() => {});
      }

      const mapped: Category = {
        id: created.id,
        name: created.name,
        slug: created.slug,
        description: created.description,
        imageUrl: created.imageUrl ? resolvePublicMediaUrl(created.imageUrl) : null,
        parentId: created.parentId,
        sortOrder: created.sortOrder ?? 0,
        isActive: created.isActive ?? true,
        count: created._count?.products || 0,
        createdAt: created.createdAt.toISOString(),
        updatedAt: created.updatedAt.toISOString()
      };

      // Sync to in-memory store
      store.categories.push({
        id: mapped.id,
        name: mapped.name,
        slug: mapped.slug,
        count: 0
      } as any);

      return mapped;
    } catch (e: any) {
      console.error('CategoryRepository.create error:', e.message);
      throw e;
    }
  }

  async update(id: string, data: Partial<Category>): Promise<Category> {
    const updateData: any = {};
    if (data.name !== undefined) updateData.name = data.name;
    if (data.slug !== undefined) {
      updateData.slug = data.slug.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    }
    if (data.description !== undefined) updateData.description = data.description;
    if (data.imageUrl !== undefined) {
      let catImage = data.imageUrl ? toStoredMediaRef(data.imageUrl) : null;
      if (catImage && (catImage.startsWith('data:image/') || catImage.includes(';base64,'))) {
        catImage = await processImagePayload(catImage, `category-${id}`, 'categories', id);
      }
      updateData.imageUrl = catImage;
    }
    if (data.sortOrder !== undefined) updateData.sortOrder = Number(data.sortOrder);
    if (data.isActive !== undefined) updateData.isActive = Boolean(data.isActive);
    if (data.parentId !== undefined) updateData.parentId = data.parentId;

    try {
      const existing = await prisma.category.findUnique({ where: { id } });
      if (!existing) {
        throw new Error('Category not found');
      }

      const oldImageKey =
        updateData.imageUrl !== undefined && existing.imageUrl && existing.imageUrl !== updateData.imageUrl
          ? existing.imageUrl
          : null;

      const updated = await prisma.category.update({
        where: { id },
        data: updateData,
        include: { _count: { select: { products: true } } }
      });

      if (updated.imageUrl) {
        await mediaService.linkVerifiedAssetsToResource('CATEGORY', updated.id, [updated.imageUrl]).catch(() => {});
      }
      if (oldImageKey) {
        await mediaService
          .replaceObjectKeysForResource('CATEGORY', updated.id, [oldImageKey], 'category_image_replaced')
          .catch(() => {});
      }

      const mapped: Category = {
        id: updated.id,
        name: updated.name,
        slug: updated.slug,
        description: updated.description,
        imageUrl: updated.imageUrl ? resolvePublicMediaUrl(updated.imageUrl) : null,
        parentId: updated.parentId,
        sortOrder: updated.sortOrder ?? 0,
        isActive: updated.isActive ?? true,
        count: updated._count?.products || 0,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString()
      };

      // Sync to store
      const storeItem = store.categories.find(c => c.id === id);
      if (storeItem) {
        if (mapped.name) storeItem.name = mapped.name;
        if (mapped.slug) storeItem.slug = mapped.slug;
      }

      return mapped;
    } catch (e: any) {
      console.error('CategoryRepository.update error:', e.message);
      throw e;
    }
  }

  async delete(id: string, reassignToCategoryId?: string): Promise<{ success: boolean; remappedCount: number }> {
    try {
      const mappedCount = await prisma.product.count({ where: { categoryId: id } });

      if (mappedCount > 0) {
        if (reassignToCategoryId) {
          // Reassign products to target category
          await prisma.product.updateMany({
            where: { categoryId: id },
            data: { categoryId: reassignToCategoryId }
          });
        } else {
          // Find fallback category or throw warning
          const fallback = await prisma.category.findFirst({
            where: { id: { not: id } }
          });
          if (fallback) {
            await prisma.product.updateMany({
              where: { categoryId: id },
              data: { categoryId: fallback.id }
            });
          } else {
            throw new Error(`Cannot delete category with ${mappedCount} products without reassigning them.`);
          }
        }
      }

      const existing = await prisma.category.findUnique({
        where: { id },
        include: { mediaAssets: { where: { deletedAt: null } } }
      });

      const keys = existing
        ? [existing.imageUrl, ...existing.mediaAssets.map((m) => m.objectKey)].filter(
            (v): v is string => Boolean(v)
          )
        : [];
      const mediaSnapshot = existing
        ? await mediaService
            .collectDeletionSnapshot([{ resourceType: 'CATEGORY', resourceId: id }], keys)
            .catch(() => ({ assetIds: [], objectKeys: keys, localUrls: [] }))
        : null;

      await prisma.category.delete({ where: { id } });

      if (mediaSnapshot) {
        await mediaService.finalizeDeletionSnapshot(mediaSnapshot, 'category_deleted').catch(() => {});
      }

      // Sync to store
      store.categories = store.categories.filter(c => c.id !== id);

      return { success: true, remappedCount: mappedCount };
    } catch (e: any) {
      console.error('CategoryRepository.delete error:', e.message);
      throw e;
    }
  }
}
