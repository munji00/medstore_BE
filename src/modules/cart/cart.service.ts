import { CartRepository } from './cart.repository.js';
import { store } from '../../db/store.js';
import { AppError } from '../../common/errors/app.error.js';
import { ErrorCodes } from '../../common/errors/error.codes.js';
import { CartSummary, CartResponseItem } from './cart.types.js';

export class CartService {
  private repo = new CartRepository();

  async getCart(cartId: string, isCod: boolean = false): Promise<CartSummary> {
    const cart = await this.repo.get(cartId);
    const items: CartResponseItem[] = [];
    let subtotal = 0;

    for (const item of cart.items) {
      const prod = store.products.find(p => p.id === item.productId);
      if (prod) {
        const itemTotal = prod.price * item.quantity;
        subtotal += itemTotal;
        items.push({
          productId: prod.id,
          quantity: item.quantity,
          product: prod,
          itemTotal
        });
      }
    }

    let couponDiscount = 0;
    if (cart.couponCode) {
      const coupon = store.coupons.find(c => c.code.toUpperCase() === cart.couponCode?.toUpperCase() && c.isActive);
      if (coupon && subtotal >= coupon.minOrder) {
        if (coupon.type === 'percentage') {
          couponDiscount = Math.round((subtotal * coupon.value) / 100);
          if (coupon.maxDiscount && couponDiscount > coupon.maxDiscount) {
            couponDiscount = coupon.maxDiscount;
          }
        } else if (coupon.type === 'flat') {
          couponDiscount = Math.min(coupon.value, subtotal);
        }
      }
    }

    const freeDeliveryThreshold = store.settings.freeDeliveryThreshold;
    const deliveryFee = subtotal >= freeDeliveryThreshold || subtotal === 0 ? 0 : store.settings.defaultDeliveryFee;
    const codFee = isCod ? store.settings.codFee : 0;
    const total = Math.max(0, subtotal - couponDiscount + deliveryFee + codFee);
    const amountNeededForFreeDelivery = Math.max(0, freeDeliveryThreshold - subtotal);

    return {
      id: cart.id,
      items,
      subtotal,
      deliveryFee,
      codFee,
      couponDiscount,
      couponCode: cart.couponCode,
      total,
      freeDeliveryThreshold,
      amountNeededForFreeDelivery
    };
  }

  async addItem(cartId: string, productId: string, quantity: number = 1) {
    const product = store.products.find(p => p.id === productId);
    if (!product) {
      throw new AppError(404, ErrorCodes.RESOURCE_NOT_FOUND, 'Product not found');
    }

    const cart = await this.repo.get(cartId);
    const existing = cart.items.find(i => i.productId === productId);
    if (existing) {
      existing.quantity += quantity;
    } else {
      cart.items.push({ productId, quantity });
    }

    await this.repo.save(cart);
    return this.getCart(cartId);
  }

  async updateItemQuantity(cartId: string, productId: string, quantity: number) {
    const cart = await this.repo.get(cartId);
    if (quantity <= 0) {
      cart.items = cart.items.filter(i => i.productId !== productId);
    } else {
      const item = cart.items.find(i => i.productId === productId);
      if (item) {
        item.quantity = quantity;
      } else {
        cart.items.push({ productId, quantity });
      }
    }

    await this.repo.save(cart);
    return this.getCart(cartId);
  }

  async removeItem(cartId: string, productId: string) {
    return this.updateItemQuantity(cartId, productId, 0);
  }

  async applyCoupon(cartId: string, code: string) {
    const coupon = store.coupons.find(c => c.code.toUpperCase() === code.toUpperCase() && c.isActive);
    if (!coupon) {
      throw new AppError(400, ErrorCodes.INVALID_INPUT, 'Invalid or expired coupon code');
    }

    const cart = await this.repo.get(cartId);
    cart.couponCode = coupon.code;
    await this.repo.save(cart);

    return this.getCart(cartId);
  }

  async removeCoupon(cartId: string) {
    const cart = await this.repo.get(cartId);
    delete cart.couponCode;
    await this.repo.save(cart);
    return this.getCart(cartId);
  }

  async clearCart(cartId: string) {
    await this.repo.clear(cartId);
    return this.getCart(cartId);
  }
}
