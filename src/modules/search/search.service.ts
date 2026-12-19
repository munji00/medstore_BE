import { prisma } from '../../infrastructure/database/prisma.js';
import { store } from '../../db/store.js';

export class SearchService {
  async search(query: string) {
    const q = (query || '').trim();
    if (!q) {
      return { products: [], categories: [], query: '', total: 0 };
    }

    try {
      const [matchedProducts, matchedCategories] = await Promise.all([
        prisma.product.findMany({
          where: {
            status: { equals: 'Published', mode: 'insensitive' },
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { shortBenefit: { contains: q, mode: 'insensitive' } },
              { brandName: { contains: q, mode: 'insensitive' } }
            ]
          },
          include: { category: true },
          take: 10,
          orderBy: { createdAt: 'desc' }
        }),
        prisma.category.findMany({
          where: {
            isActive: true,
            name: { contains: q, mode: 'insensitive' }
          },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }]
        })
      ]);

      return {
        products: matchedProducts,
        categories: matchedCategories,
        query: q,
        total: matchedProducts.length
      };
    } catch {
      const lower = q.toLowerCase();
      const matchedProducts = store.products.filter(p =>
        p.status === 'Published' && (
          p.name.toLowerCase().includes(lower) ||
          p.shortBenefit.toLowerCase().includes(lower) ||
          p.category.toLowerCase().includes(lower) ||
          p.brand.toLowerCase().includes(lower)
        )
      );
      const matchedCategories = store.categories.filter(c =>
        c.name.toLowerCase().includes(lower)
      );
      return {
        products: matchedProducts.slice(0, 10),
        categories: matchedCategories,
        query: q,
        total: matchedProducts.length
      };
    }
  }

  async getSuggestions(query: string) {
    const q = (query || '').trim();
    if (!q) return [];

    try {
      const items = await prisma.product.findMany({
        where: {
          status: { equals: 'Published', mode: 'insensitive' },
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { brandName: { contains: q, mode: 'insensitive' } }
          ]
        },
        select: {
          id: true,
          name: true,
          slug: true,
          price: true,
          primaryImage: true
        },
        take: 6,
        orderBy: { createdAt: 'desc' }
      });
      return items.map(p => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        price: p.price,
        image: p.primaryImage
      }));
    } catch {
      const lower = q.toLowerCase();
      return store.products
        .filter(p => p.status === 'Published' && p.name.toLowerCase().includes(lower))
        .slice(0, 6)
        .map(p => ({
          id: p.id,
          name: p.name,
          slug: p.slug,
          price: p.price,
          image: p.primaryImage
        }));
    }
  }
}
