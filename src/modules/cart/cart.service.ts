import { CartRepository } from './cart.repository.js';
import { store } from '../../db/store.js';
import { AppError } from '../../common/errors/app.error.js';
import { ErrorCodes } from '../../common/errors/error.codes.js';
import { CartSummary, CartResponseItem } from './cart.types.js';
import { prisma } from '../../infrastructure/database/prisma.js';
import { resolvePublicMediaUrl } from '../../infrastructure/storage/media-url.js';

export class CartService {
  private repo = new CartRepository();

  async getCart(cartId: string, isCod: boolean = false): Promise<CartSummary> {
    const cart = await this.repo.get(cartId);
    const items: CartResponseItem[] = [];
    let subtotal = 0;

    for (const item of cart.items) {
      let prod: any = store.products.find(p => p.id === item.productId);
      if (!prod) {
        prod = await prisma.product.findUnique({
          where: { id: item.productId },
          include: { combos: true }
        });
      }

      if (prod) {
        let price = prod.price;
        let mrp = prod.mrp;
        let image = resolvePublicMediaUrl(prod.primaryImage);
        let comboName: string | undefined = undefined;
        let comboQuantity: number | undefined = undefined;

        if (item.comboId) {
          const combo = (prod.combos || []).find((c: any) => c.id === item.comboId)
            || (await prisma.productCombo.findUnique({ where: { id: item.comboId } }));
          if (combo) {
            price = combo.price;
            mrp = combo.mrp || (prod.mrp * combo.quantity);
            image = combo.image ? resolvePublicMediaUrl(combo.image) : resolvePublicMediaUrl(prod.primaryImage);
            comboName = combo.name;
            comboQuantity = combo.quantity;
          }
        }

        const itemTotal = price * item.quantity;
        subtotal += itemTotal;
        items.push({
          productId: prod.id,
          comboId: item.comboId,
          comboName,
          comboQuantity,
          price,
          mrp,
          image,
          quantity: item.quantity,
          product: {
            ...prod,
            price,
            mrp,
            primaryImage: image,
            displayName: comboName ? `${prod.name} (${comboName})` : prod.name
          },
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

  async addItem(cartId: string, productId: string, quantity: number = 1, comboId?: string) {
    const product = store.products.find(p => p.id === productId)
      || (await prisma.product.findUnique({ where: { id: productId } }));
    if (!product) {
      throw new AppError(404, ErrorCodes.RESOURCE_NOT_FOUND, 'Product not found');
    }

    const cart = await this.repo.get(cartId);
    const existing = cart.items.find(i => i.productId === productId && (i.comboId || null) === (comboId || null));
    if (existing) {
      existing.quantity += quantity;
    } else {
      cart.items.push({ productId, comboId, quantity });
    }

    await this.repo.save(cart);
    return this.getCart(cartId);
  }

  async updateItemQuantity(cartId: string, productId: string, quantity: number, comboId?: string) {
    const cart = await this.repo.get(cartId);
    if (quantity <= 0) {
      cart.items = cart.items.filter(i => !(i.productId === productId && (i.comboId || null) === (comboId || null)));
    } else {
      const item = cart.items.find(i => i.productId === productId && (i.comboId || null) === (comboId || null));
      if (item) {
        item.quantity = quantity;
      } else {
        cart.items.push({ productId, comboId, quantity });
      }
    }

    await this.repo.save(cart);
    return this.getCart(cartId);
  }

  async removeItem(cartId: string, productId: string, comboId?: string) {
    return this.updateItemQuantity(cartId, productId, 0, comboId);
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
