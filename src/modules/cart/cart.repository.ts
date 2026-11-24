import { cache } from '../../infrastructure/redis/cache.js';
import { RedisKeys } from '../../infrastructure/redis/keys.js';
import { Cart } from '../../db/types.js';

const memoryCarts = new Map<string, Cart>();

export class CartRepository {
  async get(cartId: string): Promise<Cart> {
    const key = RedisKeys.cart(cartId);
    const cached = await cache.get<Cart>(key);
    if (cached) return cached;

    if (memoryCarts.has(cartId)) {
      return memoryCarts.get(cartId)!;
    }

    const newCart: Cart = { id: cartId, items: [] };
    memoryCarts.set(cartId, newCart);
    return newCart;
  }

  async save(cart: Cart): Promise<void> {
    memoryCarts.set(cart.id, cart);
    const key = RedisKeys.cart(cart.id);
    await cache.set(key, cart, 86400 * 7); // 7 days retention
  }

  async clear(cartId: string): Promise<void> {
    const empty: Cart = { id: cartId, items: [] };
    memoryCarts.set(cartId, empty);
    const key = RedisKeys.cart(cartId);
    await cache.del(key);
  }
}
