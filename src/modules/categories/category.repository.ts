import { prisma } from '../../infrastructure/database/prisma.js';
import { store } from '../../db/store.js';
import { Category } from './category.types.js';

export class CategoryRepository {
  async findAll(): Promise<Category[]> {
    try {
      const items = await prisma.category.findMany({
        include: { _count: { select: { products: true } } }
      });
      if (items && items.length) {
        return items.map((c: any) => ({
          id: c.id,
          name: c.name,
          slug: c.slug,
          count: c._count?.products || 0
        }));
      }
    } catch (e) {}

    return store.categories;
  }

  async findById(id: string): Promise<Category | null> {
    try {
      const cat = await prisma.category.findUnique({ where: { id } });
      if (cat) return { id: cat.id, name: cat.name, slug: cat.slug, count: 0 };
    } catch (e) {}

    return store.categories.find(c => c.id === id || c.slug === id) || null;
  }
}
