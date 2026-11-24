import { store } from '../../db/store.js';

export class ImageService {
  async getImagesForProduct(productId: string) {
    const product = store.products.find(p => p.id === productId || p.slug === productId);
    if (!product) return [];

    return product.galleryImages.map((url, idx) => ({
      id: `img_${productId}_${idx}`,
      productId: product.id,
      url,
      altText: `${product.name} view ${idx + 1}`,
      sortOrder: idx
    }));
  }
}
