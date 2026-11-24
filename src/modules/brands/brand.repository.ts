import { prisma } from '../../infrastructure/database/prisma.js';
import { store } from '../../db/store.js';
import { Brand } from './brand.types.js';

export class BrandRepository {
  async findAll(): Promise<Brand[]> {
    try {
      const items = await prisma.brand.findMany();
      if (items && items.length) return items;
    } catch (e) {}

    const brandsSet = new Set<string>();
    store.products.forEach(p => { if (p.brand) brandsSet.add(p.brand); });
    return Array.from(brandsSet).map((name, index) => ({
      id: `brand_${index + 1}`,
      name,
      slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
    }));
  }
}
