import { ProductRepository } from './product.repository.js';
import { cache } from '../../infrastructure/redis/cache.js';
import { RedisKeys } from '../../infrastructure/redis/keys.js';
import { AppError } from '../../common/errors/app.error.js';
import { ErrorCodes } from '../../common/errors/error.codes.js';
import { logger } from '../../observability/logger.js';
import { store } from '../../db/store.js';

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

    const { items, count } = await this.repo.findMany(filter, skip, limit, orderBy);
    const totalPages = Math.ceil(count / limit);

    const mappedItems = items.map((p: any) => ({
      ...p,
      category: p.category?.name || p.dosageForm,
      categorySlug: p.category?.slug,
      primaryImage: p.primaryImage || '/dummy-product.jpg',
      secondaryImage: p.secondaryImage || p.primaryImage || '/dummy-product.jpg',
      galleryImages: Array.isArray(p.galleryImages) && p.galleryImages.length > 0 ? p.galleryImages : [p.primaryImage || '/dummy-product.jpg']
    }));

    const result = {
      items: mappedItems,
      total: count,
      page,
      limit,
      totalPages
    };

    await cache.set(cacheKey, result, 300); // 5 min cache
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

    const mappedProduct: any = {
      ...product,
      category: (product as any).category?.name || (product as any).dosageForm,
      categorySlug: (product as any).category?.slug,
      primaryImage: product.primaryImage || '/dummy-product.jpg',
      secondaryImage: product.secondaryImage || product.primaryImage || '/dummy-product.jpg',
      galleryImages: Array.isArray(product.galleryImages) && product.galleryImages.length > 0
        ? product.galleryImages
        : [product.primaryImage || '/dummy-product.jpg'],
      bottomImages: Array.isArray((product as any).bottomImages) ? (product as any).bottomImages : [],
      combos: (product as any).combos || []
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
