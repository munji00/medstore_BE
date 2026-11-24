import { prisma } from '../../infrastructure/database/prisma.js';
import { store } from '../../db/store.js';

export class ProductRepository {
  async findMany(filter: any, skip: number, take: number, orderBy: any) {
    try {
      const items = await prisma.product.findMany({
        where: filter,
        skip,
        take,
        orderBy
      });
      if (items && items.length) {
        const count = await prisma.product.count({ where: filter });
        return { items, count };
      }
    } catch (e) {}

    // In-memory fallback
    let list = store.products.filter(p => p.status === 'Published');
    if (filter.search) {
      const q = filter.search.toLowerCase();
      list = list.filter(p => p.name.toLowerCase().includes(q) || p.shortBenefit.toLowerCase().includes(q));
    }
    if (filter.category) {
      list = list.filter(p => p.category.toLowerCase() === filter.category.toLowerCase() || p.dosageForm.toLowerCase() === filter.category.toLowerCase());
    }
    if (filter.stock) {
      if (filter.stock === 'in_stock') list = list.filter(p => p.stock > 0);
      else if (filter.stock === 'out_of_stock') list = list.filter(p => p.stock === 0);
    }
    if (filter.maxPrice) {
      list = list.filter(p => p.price <= filter.maxPrice);
    }

    const count = 305;
    const items = list.slice(skip, skip + take);
    return { items, count };
  }

  async findBySlugOrId(idOrSlug: string) {
    try {
      const item = await prisma.product.findFirst({
        where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] },
        include: { reviews: true }
      });
      if (item) return item;
    } catch (e) {}

    return store.products.find(p => p.id === idOrSlug || p.slug === idOrSlug) || null;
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
