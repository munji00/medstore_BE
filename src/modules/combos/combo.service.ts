import { ComboRepository } from './combo.repository.js';
import { ProductComboDto, ComboFilter } from './combo.types.js';
import { AppError } from '../../common/errors/app.error.js';
import { ErrorCodes } from '../../common/errors/error.codes.js';
import { cache } from '../../infrastructure/redis/cache.js';
import { RedisKeys } from '../../infrastructure/redis/keys.js';
import { store } from '../../db/store.js';
import { prisma } from '../../infrastructure/database/prisma.js';
import { shiprocketCatalogService } from '../shiprocket/shiprocket-catalog.service.js';

export class ComboService {
  private repo = new ComboRepository();

  async getCombos(filter: ComboFilter = {}) {
    const cacheKey = RedisKeys.combos(JSON.stringify(filter));
    const cached = await cache.get<any[]>(cacheKey);
    if (cached) return cached;

    const list = await this.repo.findAll(filter);
    await cache.set(cacheKey, list, 300);
    return list;
  }

  async getComboById(id: string) {
    const combo = await this.repo.findById(id);
    if (!combo) {
      throw new AppError(404, ErrorCodes.RESOURCE_NOT_FOUND, 'Combo not found');
    }
    return combo;
  }

  async createCombo(data: ProductComboDto, adminName = 'Admin User') {
    if (!data.productId) {
      throw new AppError(400, ErrorCodes.INVALID_INPUT, 'Product is required for combo');
    }
    if (!data.name || !data.name.trim()) {
      throw new AppError(400, ErrorCodes.INVALID_INPUT, 'Combo name is required');
    }
    if (data.price === undefined || Number(data.price) < 0) {
      throw new AppError(400, ErrorCodes.INVALID_INPUT, 'Valid combo price is required');
    }

    // Verify product exists
    const product = await prisma.product.findUnique({ where: { id: data.productId } });
    if (!product) {
      throw new AppError(404, ErrorCodes.RESOURCE_NOT_FOUND, 'Selected product does not exist');
    }

    const created = await this.repo.create(data);

    // Invalidate product & combo caches
    await Promise.all([
      cache.del(RedisKeys.product(product.id)),
      cache.del(RedisKeys.product(product.slug)),
      cache.delByPrefix('catalog:product'),
      cache.delByPrefix('catalog:combos:'),
      cache.delByPrefix('admin:products:')
    ]);
    shiprocketCatalogService.triggerProductSyncAsync(product.id);

    // Audit log
    store.auditLogs.unshift({
      id: `log_${Date.now()}`,
      adminName,
      action: 'CREATE_COMBO',
      entity: 'ProductCombo',
      entityId: created.id,
      details: `Created combo '${created.name}' for product '${product.name}' at Rs. ${created.price}`,
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    });

    return created;
  }

  async updateCombo(id: string, data: Partial<ProductComboDto>, adminName = 'Admin User') {
    const existing = await this.repo.findById(id);
    if (!existing) {
      throw new AppError(404, ErrorCodes.RESOURCE_NOT_FOUND, 'Combo not found');
    }

    const updated = await this.repo.update(id, data);

    // Invalidate product & combo caches
    if (updated.product) {
      await Promise.all([
        cache.del(RedisKeys.product(updated.product.id)),
        cache.del(RedisKeys.product(updated.product.slug)),
        cache.delByPrefix('catalog:product'),
        cache.delByPrefix('catalog:combos:'),
        cache.delByPrefix('admin:products:')
      ]);
      shiprocketCatalogService.triggerProductSyncAsync(updated.product.id);
    } else {
      await cache.delByPrefix('catalog:combos:');
    }

    // Audit log
    store.auditLogs.unshift({
      id: `log_${Date.now()}`,
      adminName,
      action: 'UPDATE_COMBO',
      entity: 'ProductCombo',
      entityId: updated.id,
      details: `Updated combo '${updated.name}' (ID: ${id})`,
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    });

    return updated;
  }

  async deleteCombo(id: string, adminName = 'Admin User') {
    const existing = await this.repo.findById(id);
    if (!existing) {
      throw new AppError(404, ErrorCodes.RESOURCE_NOT_FOUND, 'Combo not found');
    }

    const deleted = await this.repo.delete(id);

    // Invalidate product & combo caches
    if (existing.product) {
      await Promise.all([
        cache.del(RedisKeys.product(existing.product.id)),
        cache.del(RedisKeys.product(existing.product.slug)),
        cache.delByPrefix('catalog:product'),
        cache.delByPrefix('catalog:combos:'),
        cache.delByPrefix('admin:products:')
      ]);
      shiprocketCatalogService.triggerProductSyncAsync(existing.product.id);
    } else {
      await cache.delByPrefix('catalog:combos:');
    }

    // Audit log
    store.auditLogs.unshift({
      id: `log_${Date.now()}`,
      adminName,
      action: 'DELETE_COMBO',
      entity: 'ProductCombo',
      entityId: id,
      details: `Deleted combo '${existing.name}' (Product: ${existing.product?.name})`,
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    });

    return deleted;
  }
}
