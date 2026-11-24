import { store } from '../../db/store.js';

export class SearchService {
  async search(query: string) {
    const q = (query || '').toLowerCase().trim();
    if (!q) {
      return { products: [], categories: [], query: '', total: 0 };
    }

    const matchedProducts = store.products.filter(p =>
      p.name.toLowerCase().includes(q) ||
      p.shortBenefit.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      p.brand.toLowerCase().includes(q)
    );

    const matchedCategories = store.categories.filter(c =>
      c.name.toLowerCase().includes(q)
    );

    return {
      products: matchedProducts.slice(0, 10),
      categories: matchedCategories,
      query,
      total: matchedProducts.length
    };
  }

  async getSuggestions(query: string) {
    const q = (query || '').toLowerCase().trim();
    if (!q) return [];

    const suggestions: string[] = [];
    store.products.forEach(p => {
      if (p.name.toLowerCase().includes(q) && !suggestions.includes(p.name)) {
        suggestions.push(p.name);
      }
    });

    return suggestions.slice(0, 5);
  }
}
