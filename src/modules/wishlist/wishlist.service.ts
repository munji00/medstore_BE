import { WishlistRepository } from './wishlist.repository.js';
import { store } from '../../db/store.js';

export class WishlistService {
  private repo = new WishlistRepository();

  async getWishlist(userId: string) {
    const productIds = await this.repo.getProductIds(userId);
    return store.products.filter(p => productIds.includes(p.id));
  }

  async toggleWishlist(userId: string, productId: string) {
    const current = await this.repo.getProductIds(userId);
    const exists = current.includes(productId);
    if (exists) {
      await this.repo.remove(userId, productId);
      return { added: false, productId };
    } else {
      await this.repo.add(userId, productId);
      return { added: true, productId };
    }
  }
}
