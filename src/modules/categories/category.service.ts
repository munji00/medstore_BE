import { CategoryRepository } from './category.repository.js';
import { cache } from '../../infrastructure/redis/cache.js';
import { RedisKeys } from '../../infrastructure/redis/keys.js';
import { store } from '../../db/store.js';
import { shiprocketCatalogService } from '../shiprocket/shiprocket-catalog.service.js';

export class CategoryService {
  private repo = new CategoryRepository();

  async getCategories(includeHidden = false) {
    const cacheKey = includeHidden ? RedisKeys.categoriesAdmin() : RedisKeys.categories();
    const cached = await cache.get(cacheKey);
    if (cached) return cached;

    const list = await this.repo.findAll(includeHidden);
    await cache.set(cacheKey, list, 3600);
    return list;
  }

  async getCategoryById(id: string) {
    return this.repo.findById(id);
  }

  async createCategory(data: any, adminName?: string) {
    const created = await this.repo.create(data);
    await this.invalidateCategoryCache();
    shiprocketCatalogService.triggerCollectionSyncAsync(created);

    store.auditLogs.unshift({
      id: `log_${Date.now()}`,
      adminName: adminName || 'Admin',
      action: 'CATEGORY_CREATED',
      entity: 'Category',
      entityId: created.id,
      details: `Created new category "${created.name}" (Slug: ${created.slug})`,
      after: created,
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    });

    return created;
  }

  async updateCategory(id: string, data: any, adminName?: string) {
    const updated = await this.repo.update(id, data);
    await this.invalidateCategoryCache();
    shiprocketCatalogService.triggerCollectionSyncAsync(updated);

    store.auditLogs.unshift({
      id: `log_${Date.now()}`,
      adminName: adminName || 'Admin',
      action: 'CATEGORY_UPDATED',
      entity: 'Category',
      entityId: id,
      details: `Updated category "${updated.name}"`,
      after: updated,
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    });

    return updated;
  }

  async deleteCategory(id: string, reassignTo?: string, adminName?: string) {
    const result = await this.repo.delete(id, reassignTo);
    await this.invalidateCategoryCache();
    shiprocketCatalogService.triggerCollectionSyncAsync(id);

    store.auditLogs.unshift({
      id: `log_${Date.now()}`,
      adminName: adminName || 'Admin',
      action: 'CATEGORY_DELETED',
      entity: 'Category',
      entityId: id,
      details: `Deleted category (${result.remappedCount} products remapped)`,
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    });

    return result;
  }

  private async invalidateCategoryCache() {
    await Promise.all([
      cache.del(RedisKeys.categories()).catch(() => {}),
      cache.del(RedisKeys.categoriesAdmin()).catch(() => {}),
      cache.delByPrefix('catalog:category').catch(() => {}),
      cache.delByPrefix('catalog:product').catch(() => {}),
      cache.delByPrefix('admin:products:').catch(() => {})
    ]);
  }
}
