import { BrandRepository } from './brand.repository.js';
import { cache } from '../../infrastructure/redis/cache.js';
import { RedisKeys } from '../../infrastructure/redis/keys.js';

export class BrandService {
  private repo = new BrandRepository();

  async getBrands() {
    return cache.remember(RedisKeys.brands(), 1800, () => this.repo.findAll());
  }

  async getBrandById(id: string) {
    return this.repo.findById(id);
  }

  async createBrand(data: { id?: string; name: string; slug?: string; imageUrl?: string | null }) {
    const created = await this.repo.create(data);
    await cache.del(RedisKeys.brands()).catch(() => {});
    return created;
  }

  async updateBrand(id: string, data: { name?: string; slug?: string; imageUrl?: string | null }) {
    const updated = await this.repo.update(id, data);
    await cache.del(RedisKeys.brands()).catch(() => {});
    return updated;
  }

  async deleteBrand(id: string) {
    const result = await this.repo.delete(id);
    await cache.del(RedisKeys.brands()).catch(() => {});
    return result;
  }
}
