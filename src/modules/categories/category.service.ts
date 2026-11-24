import { CategoryRepository } from './category.repository.js';
import { cache } from '../../infrastructure/redis/cache.js';
import { RedisKeys } from '../../infrastructure/redis/keys.js';

export class CategoryService {
  private repo = new CategoryRepository();

  async getCategories() {
    const cacheKey = RedisKeys.categories();
    const cached = await cache.get(cacheKey);
    if (cached) return cached;

    const list = await this.repo.findAll();
    await cache.set(cacheKey, list, 3600);
    return list;
  }
}
