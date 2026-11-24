import { WishlistItem } from './wishlist.types.js';

const memoryWishlist = new Map<string, Set<string>>();

export class WishlistRepository {
  async getProductIds(userId: string): Promise<string[]> {
    if (!memoryWishlist.has(userId)) return [];
    return Array.from(memoryWishlist.get(userId)!);
  }

  async add(userId: string, productId: string): Promise<void> {
    if (!memoryWishlist.has(userId)) {
      memoryWishlist.set(userId, new Set());
    }
    memoryWishlist.get(userId)!.add(productId);
  }

  async remove(userId: string, productId: string): Promise<void> {
    if (memoryWishlist.has(userId)) {
      memoryWishlist.get(userId)!.delete(productId);
    }
  }
}
