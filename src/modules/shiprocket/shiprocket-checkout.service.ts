import { prisma } from '../../infrastructure/database/prisma.js';
import { cache } from '../../infrastructure/redis/cache.js';
import { RedisKeys } from '../../infrastructure/redis/keys.js';
import { store } from '../../db/store.js';
import { ENV } from '../../config/env.js';
import { AppError } from '../../common/errors/app.error.js';
import { ErrorCodes } from '../../common/errors/error.codes.js';
import { logger } from '../../observability/logger.js';
import { CartService } from '../cart/cart.service.js';
import { shiprocketClient } from './shiprocket.client.js';
import { shiprocketCatalogService } from './shiprocket-catalog.service.js';
import { ShiprocketCartItemInput, ShiprocketCheckoutTokenRequest } from './shiprocket.types.js';

export interface CreateCheckoutTokenInput {
  cartId: string;
  userId?: string;
  productId?: string;
  comboId?: string;
  quantity?: number;
  redirectUrl?: string;
  customAttributes?: Record<string, unknown>;
}

export interface CreateCheckoutTokenOutput {
  token: string;
  expiresAt: string;
  shiprocketOrderId: string;
  fallbackUrl: string;
  redirectUrl: string;
}

export class ShiprocketCheckoutService {
  private cartService = new CartService();

  /**
   * Builds server-verified Shiprocket cart items from DB/Cart state and requests a checkout token.
   */
  public async createCheckoutToken(input: CreateCheckoutTokenInput): Promise<CreateCheckoutTokenOutput> {
    if (!ENV.SHIPROCKET_CHECKOUT_ENABLED) {
      throw new AppError(503, ErrorCodes.EXTERNAL_SERVICE_ERROR, 'Shiprocket checkout is currently disabled');
    }

    if (!shiprocketClient.isConfigured()) {
      throw new AppError(503, ErrorCodes.EXTERNAL_SERVICE_ERROR, 'Shiprocket credentials are not configured on server');
    }

    const srItems: ShiprocketCartItemInput[] = [];
    const snapshotItems: Array<{
      productId: string;
      comboId?: string;
      variantId: string;
      name: string;
      price: number;
      mrp: number;
      quantity: number;
    }> = [];

    if (input.productId) {
      // Direct "Buy Now" item flow (loaded authoritatively from DB/store)
      const qty = Math.max(1, Number(input.quantity) || 1);
      let product: any = null;
      try {
        product = await prisma.product.findUnique({
          where: { id: input.productId },
          include: { variants: true, combos: true }
        });
      } catch {}

      if (!product) {
        product = store.products.find(p => p.id === input.productId);
      }
      if (!product) {
        throw new AppError(404, ErrorCodes.RESOURCE_NOT_FOUND, 'Product not found');
      }

      let combo: any = null;
      if (input.comboId) {
        combo = (product.combos || []).find((c: any) => c.id === input.comboId)
          || await prisma.productCombo.findUnique({ where: { id: input.comboId } }).catch(() => null);
        if (!combo) {
          throw new AppError(404, ErrorCodes.RESOURCE_NOT_FOUND, 'Selected pack combo not found');
        }
      }

      const requiredUnits = qty * (combo ? Math.max(1, Number(combo.quantity || 2)) : 1);
      if (Number(product.stock ?? 0) < requiredUnits) {
        throw new AppError(400, ErrorCodes.OUT_OF_STOCK, `Insufficient stock for ${product.name}`);
      }

      const variantId = await shiprocketCatalogService.getVariantIdForCartItem(product, combo);
      srItems.push({ variant_id: variantId, quantity: qty });
      snapshotItems.push({
        productId: product.id,
        comboId: combo?.id,
        variantId,
        name: combo ? `${product.name} (${combo.name})` : product.name,
        price: combo ? combo.price : product.price,
        mrp: combo ? (combo.mrp || product.mrp * combo.quantity) : product.mrp,
        quantity: qty
      });
    } else {
      // Cart Checkout flow
      const cart = await this.cartService.getCart(input.cartId);
      if (!cart.items || cart.items.length === 0) {
        throw new AppError(400, ErrorCodes.INVALID_INPUT, 'Your cart is empty');
      }

      for (const item of cart.items) {
        const prod = item.product;
        let combo: any = null;
        if (item.comboId) {
          combo = (prod.combos || []).find((c: any) => c.id === item.comboId)
            || await prisma.productCombo.findUnique({ where: { id: item.comboId } }).catch(() => null);
        }

        const requiredUnits = item.quantity * (combo ? Math.max(1, Number(combo.quantity || 2)) : 1);
        if (Number(prod.stock ?? 0) < requiredUnits) {
          throw new AppError(400, ErrorCodes.OUT_OF_STOCK, `Insufficient stock for ${prod.name}`);
        }

        const variantId = await shiprocketCatalogService.getVariantIdForCartItem(prod, combo);
        srItems.push({ variant_id: variantId, quantity: item.quantity });
        snapshotItems.push({
          productId: item.productId,
          comboId: item.comboId,
          variantId,
          name: prod.displayName || prod.name,
          price: item.price ?? prod.price,
          mrp: item.mrp ?? prod.mrp,
          quantity: item.quantity
        });
      }
    }

    const safeRedirectUrl = input.redirectUrl && /^https?:\/\//i.test(input.redirectUrl)
      ? input.redirectUrl
      : `${ENV.CLIENT_APP_URL}/checkout/shiprocket-return`;

    const requestBody: ShiprocketCheckoutTokenRequest = {
      cart_data: {
        items: srItems,
        custom_attributes: {
          cart_id: input.cartId,
          ...(input.userId ? { user_id: input.userId } : {}),
          ...(input.customAttributes || {})
        },
        mobile_app: false
      },
      redirect_url: safeRedirectUrl,
      timestamp: new Date().toISOString()
    };

    const apiResponse = await shiprocketClient.createCheckoutAccessToken(requestBody);

    if (!apiResponse.ok || !apiResponse.result?.token || !apiResponse.result?.data?.order_id) {
      logger.error(`[ShiprocketCheckout] Failed to create checkout access token: ${apiResponse.error}`);
      throw new AppError(
        apiResponse.statusCode >= 400 && apiResponse.statusCode < 500 ? apiResponse.statusCode : 502,
        ErrorCodes.EXTERNAL_SERVICE_ERROR,
        apiResponse.error || 'Unable to initiate Shiprocket checkout right now'
      );
    }

    const { token, expires_at, data } = apiResponse.result;
    const shiprocketOrderId = String(data.order_id);
    const expiresAtDate = expires_at ? new Date(expires_at) : new Date(Date.now() + 25 * 60 * 1000);

    const sessionRecord = {
      shiprocketOrderId,
      cartId: input.cartId,
      userId: input.userId || null,
      token,
      expiresAt: expiresAtDate.toISOString(),
      redirectUrl: safeRedirectUrl,
      status: 'CREATED',
      cartSnapshot: snapshotItems
    };

    // Persist session to PostgreSQL & Redis
    try {
      await prisma.shiprocketCheckoutSession.upsert({
        where: { shiprocketOrderId },
        create: {
          shiprocketOrderId,
          cartId: input.cartId,
          userId: input.userId || null,
          token,
          expiresAt: expiresAtDate,
          redirectUrl: safeRedirectUrl,
          status: 'CREATED',
          cartSnapshot: snapshotItems as any
        },
        update: {
          token,
          expiresAt: expiresAtDate,
          cartSnapshot: snapshotItems as any
        }
      });
    } catch (err: any) {
      logger.warn(`[ShiprocketCheckout] Could not persist session in DB (using Redis fallback): ${err.message}`);
    }

    await cache.set(RedisKeys.shiprocketSession(shiprocketOrderId), sessionRecord, 86400).catch(() => {});

    logger.info(`[ShiprocketCheckout] Issued checkout token for SR order ${shiprocketOrderId} (cart: ${input.cartId})`);

    return {
      token,
      expiresAt: expiresAtDate.toISOString(),
      shiprocketOrderId,
      fallbackUrl: `${ENV.CLIENT_APP_URL}/checkout`,
      redirectUrl: safeRedirectUrl
    };
  }
}

export const shiprocketCheckoutService = new ShiprocketCheckoutService();
