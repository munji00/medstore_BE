import { ProductRepository } from './product.repository.js';
import { cache } from '../../infrastructure/redis/cache.js';
import { RedisKeys } from '../../infrastructure/redis/keys.js';
import { AppError } from '../../common/errors/app.error.js';
import { ErrorCodes } from '../../common/errors/error.codes.js';
import { logger } from '../../observability/logger.js';
import { store } from '../../db/store.js';
import { resolvePublicMediaUrl } from '../../infrastructure/storage/media-url.js';
import { buildVariantsSummary } from '../media/media.service.js';
import { prisma } from '../../infrastructure/database/prisma.js';

export class ProductService {
  private repo = new ProductRepository();

  async getProducts(queryParams: any) {
    const page = Math.max(1, parseInt(queryParams.page) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(queryParams.limit) || 20));
    const skip = (page - 1) * limit;

    const cacheKey = RedisKeys.productList(JSON.stringify({ ...queryParams, page, limit }));
    const cached = await cache.get<{ items: any[]; total: number; page: number; limit: number; totalPages: number }>(cacheKey);
    if (cached) {
      return cached;
    }

    const filter: any = {};
    if (queryParams.search) filter.search = queryParams.search;
    if (queryParams.category) filter.category = queryParams.category;
    if (queryParams.dosageForm) filter.dosageForm = queryParams.dosageForm;
    if (queryParams.stock) filter.stock = queryParams.stock;
    if (queryParams.maxPrice) filter.maxPrice = parseFloat(queryParams.maxPrice);

    let orderBy: any = { createdAt: 'desc' };
    if (queryParams.sort === 'price_asc') orderBy = { price: 'asc' };
    else if (queryParams.sort === 'price_desc') orderBy = { price: 'desc' };
    else if (queryParams.sort === 'rating_desc') orderBy = { rating: 'desc' };

    const { items, count, error } = await this.repo.findMany(filter, skip, limit, orderBy);
    const totalPages = Math.ceil(count / limit);

    // Only query combo mediaAssets for combos that actually have a custom R2 image
    const comboIdsWithImages = items
      .flatMap((p: any) => (Array.isArray(p.combos) ? p.combos : []))
      .filter((c: any) => Boolean(c?.image))
      .map((c: any) => c.id);
    const comboAssets = comboIdsWithImages.length
      ? await prisma.mediaAsset
          .findMany({
            where: { resourceType: 'COMBO', resourceId: { in: comboIdsWithImages }, status: 'VERIFIED', deletedAt: null }
          })
          .catch(() => [])
      : [];
    const comboAssetMap = new Map<string, any[]>();
    for (const a of comboAssets) {
      const list = comboAssetMap.get(a.resourceId) || [];
      list.push(a);
      comboAssetMap.set(a.resourceId, list);
    }

    const mappedItems = items.map((p: any) => {
      const primaryUrl = resolvePublicMediaUrl(p.primaryImage);
      const secondaryUrl = resolvePublicMediaUrl(p.secondaryImage || p.primaryImage);
      const galleryUrls =
        Array.isArray(p.galleryImages) && p.galleryImages.length > 0
          ? p.galleryImages.map((g: string) => resolvePublicMediaUrl(g))
          : [primaryUrl];
      const mediaGroups = Array.isArray(p.mediaAssets) ? buildVariantsSummary(p.mediaAssets) : [];
      const primaryMediaGroup = mediaGroups[0];
      const combos = Array.isArray(p.combos)
        ? p.combos.map((c: any) => {
            const cGroups = buildVariantsSummary(comboAssetMap.get(c.id) || []);
            return {
              ...c,
              image: c.image ? resolvePublicMediaUrl(c.image) : null,
              ...(cGroups[0]?.srcSet ? { srcSet: cGroups[0].srcSet } : {})
            };
          })
        : [];
      return {
        ...p,
        category: p.category?.name || p.dosageForm,
        categorySlug: p.category?.slug,
        primaryImage: primaryUrl,
        secondaryImage: secondaryUrl,
        primaryImageSrcSet: primaryMediaGroup?.srcSet,
        imageVariants: mediaGroups,
        galleryImages: galleryUrls,
        combos
      };
    });

    const result = {
      items: mappedItems,
      total: count,
      page,
      limit,
      totalPages
    };

    if (!error) {
      await cache.set(cacheKey, result, 300); // 5 min cache
    }
    return result;
  }

  async getProductByIdOrSlug(idOrSlug: string) {
    const cacheKey = RedisKeys.product(idOrSlug);
    const cached = await cache.get(cacheKey);
    if (cached) return cached;

    const product = await this.repo.findBySlugOrId(idOrSlug);
    if (!product) {
      throw new AppError(404, ErrorCodes.RESOURCE_NOT_FOUND, `Product not found: ${idOrSlug}`);
    }

    const primaryUrl = resolvePublicMediaUrl(product.primaryImage);
    const secondaryUrl = resolvePublicMediaUrl(product.secondaryImage || product.primaryImage);
    const galleryUrls =
      Array.isArray(product.galleryImages) && product.galleryImages.length > 0
        ? product.galleryImages.map((g: string) => resolvePublicMediaUrl(g))
        : [primaryUrl];
    const bottomUrls = Array.isArray((product as any).bottomImages)
      ? (product as any).bottomImages.map((b: string) => resolvePublicMediaUrl(b))
      : [];

    const mediaGroups = Array.isArray((product as any).mediaAssets)
      ? buildVariantsSummary((product as any).mediaAssets)
      : [];

    const rawCombos = Array.isArray((product as any).combos) ? (product as any).combos : [];
    const comboIds = rawCombos.map((c: any) => c.id);
    const comboAssets = comboIds.length
      ? await prisma.mediaAsset
          .findMany({
            where: { resourceType: 'COMBO', resourceId: { in: comboIds }, status: 'VERIFIED', deletedAt: null }
          })
          .catch(() => [])
      : [];
    const comboAssetMap = new Map<string, any[]>();
    for (const a of comboAssets) {
      const list = comboAssetMap.get(a.resourceId) || [];
      list.push(a);
      comboAssetMap.set(a.resourceId, list);
    }

    const mappedProduct: any = {
      ...product,
      category: (product as any).category?.name || (product as any).dosageForm,
      categorySlug: (product as any).category?.slug,
      primaryImage: primaryUrl,
      secondaryImage: secondaryUrl,
      primaryImageSrcSet: mediaGroups[0]?.srcSet,
      imageVariants: mediaGroups,
      galleryImages: galleryUrls,
      bottomImages: bottomUrls,
      reviews: Array.isArray((product as any).reviews)
        ? (product as any).reviews.map((rev: any) => ({
            ...rev,
            images: Array.isArray(rev.images)
              ? rev.images.map((img: string) => resolvePublicMediaUrl(img)).filter(Boolean)
              : []
          }))
        : [],
      combos: rawCombos.map((c: any) => {
        const cGroups = buildVariantsSummary(comboAssetMap.get(c.id) || []);
        return {
          ...c,
          image: c.image ? resolvePublicMediaUrl(c.image) : null,
          ...(cGroups[0]?.srcSet ? { srcSet: cGroups[0].srcSet } : {})
        };
      })
    };

    await cache.set(cacheKey, mappedProduct, 600);
    return mappedProduct;
  }

  async createProduct(dto: any) {
    const created = await this.repo.create(dto);
    logger.info(`Product created: ${created.name} (${created.id})`);
    await cache.delByPrefix('catalog:product');
    return created;
  }

  async updateRating(productId: string, data: {
    newRating: number;
    reviewMessage?: string;
    dummyUserName?: string;
    labelShown?: string;
    internalReason: string;
    adminName?: string;
  }) {
    const product: any = await this.repo.findBySlugOrId(productId, true);
    if (!product) {
      throw new AppError(404, ErrorCodes.RESOURCE_NOT_FOUND, 'Product not found');
    }

    const updated = await this.repo.updateRating(productId, data.newRating);

    // Invalidate product cache
    await cache.del(RedisKeys.product(productId));
    if (product.slug) {
      await cache.del(RedisKeys.product(product.slug));
    }

    // Record audit log
    const auditEntry = {
      id: `log_${Date.now()}`,
      adminName: data.adminName || 'Admin User',
      action: 'UPDATE_PRODUCT_RATING',
      entity: 'Product',
      entityId: productId,
      details: `Rating adjusted to ${data.newRating}. Reason: ${data.internalReason}. Label: ${data.labelShown || 'MedStore team review'}${data.dummyUserName ? ` by ${data.dummyUserName}` : ''}`,
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    };
    store.auditLogs.unshift(auditEntry);

    logger.info(`Product rating updated for ${productId} to ${data.newRating}`);
    return { product: updated, auditLog: auditEntry };
  }
}
