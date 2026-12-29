import { prisma } from '../../infrastructure/database/prisma.js';
import { store } from '../../db/store.js';

export class ProductRepository {
  async findMany(filter: any, skip: number, take: number, orderBy: any) {
    const where: any = {};
    const andConditions: any[] = [];

    if (!filter.includeHidden) {
      where.status = { equals: 'Published', mode: 'insensitive' };
    }

    if (filter.search) {
      andConditions.push({
        OR: [
          { name: { contains: filter.search, mode: 'insensitive' } },
          { shortBenefit: { contains: filter.search, mode: 'insensitive' } }
        ]
      });
    }

    if (filter.category) {
      const cats = filter.category.split(',').map((c: string) => c.trim()).filter(Boolean);
      andConditions.push({
        OR: [
          { categoryId: { in: cats } },
          { category: { name: { in: cats, mode: 'insensitive' } } },
          { category: { slug: { in: cats, mode: 'insensitive' } } },
          { dosageForm: { in: cats, mode: 'insensitive' } }
        ]
      });
    }

    if (filter.dosageForm) {
      const forms = filter.dosageForm.split(',').map((f: string) => f.trim()).filter(Boolean);
      where.dosageForm = { in: forms, mode: 'insensitive' };
    }

    if (filter.stock) {
      if (filter.stock === 'in_stock') where.stock = { gt: 0 };
      else if (filter.stock === 'out_of_stock') where.stock = 0;
    }

    if (filter.maxPrice) {
      where.price = { lte: Math.round(Number(filter.maxPrice)) };
    }

    if (andConditions.length > 0) {
      where.AND = andConditions;
    }

    try {
      const [items, count] = await Promise.all([
        prisma.product.findMany({
          where,
          skip,
          take,
          orderBy,
          include: {
            images: true,
            category: true,
            mediaAssets: {
              where: { resourceType: 'PRODUCT', status: 'VERIFIED', deletedAt: null },
              orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }]
            },
            combos: {
              where: { isActive: true },
              orderBy: [{ sortOrder: 'asc' }, { quantity: 'asc' }]
            }
          }
        }),
        prisma.product.count({ where })
      ]);
      return { items, count, error: false };
    } catch (e: any) {
      console.error('ProductRepository findMany error:', e.message);
      return { items: [], count: 0, error: true };
    }
  }

  async findBySlugOrId(idOrSlug: string, includeHidden = false) {
    try {
      const where: any = { OR: [{ id: idOrSlug }, { slug: idOrSlug }] };
      if (!includeHidden) {
        where.status = { equals: 'Published', mode: 'insensitive' };
      }
      return await prisma.product.findFirst({
        where,
        include: {
          category: true,
          reviews: {
            where: { isHidden: false },
            orderBy: { createdAt: 'desc' }
          },
          images: true,
          mediaAssets: {
            where: { resourceType: 'PRODUCT', status: 'VERIFIED', deletedAt: null },
            orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }]
          },
          combos: {
            where: { isActive: true },
            orderBy: [{ sortOrder: 'asc' }, { quantity: 'asc' }]
          }
        }
      });
    } catch (e: any) {
      console.error('ProductRepository findBySlugOrId error:', e.message);
      return null;
    }
  }

  async create(data: any) {
    try {
      const created = await prisma.product.create({ data });
      if (created) return created;
    } catch (e) {}
    store.products.unshift(data);
    return data;
  }

  async update(id: string, data: any) {
    try {
      const updated = await prisma.product.update({ where: { id }, data });
      if (updated) return updated;
    } catch (e) {}
    const prod = store.products.find(p => p.id === id);
    if (prod) Object.assign(prod, data);
    return prod;
  }

  async updateRating(id: string, rating: number) {
    try {
      const updated = await prisma.product.update({
        where: { id },
        data: { rating, ratingOverride: rating }
      });
      if (updated) return updated;
    } catch (e) {}
    const prod = store.products.find(p => p.id === id);
    if (prod) {
      prod.rating = rating;
      prod.ratingOverride = rating;
    }
    return prod;
  }
}

export const productRepository = new ProductRepository();
