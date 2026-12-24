import { Request, Response } from 'express';
import { CartService } from './cart.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';

export class CartController {
  private service = new CartService();

  private getCartId(req: Request): string {
    return (
      (req as any).user?.id ||
      (req.headers['x-session-id'] as string) ||
      (req.headers['x-cart-id'] as string) ||
      req.cookies?.cart_id ||
      'guest_default_cart'
    );
  }

  get = async (req: Request, res: Response) => {
    const cartId = this.getCartId(req);
    const isCod = req.query.isCod === 'true';
    const cart = await this.service.getCart(cartId, isCod);
    return ApiResponse.success(res, cart);
  };

  addItem = async (req: Request, res: Response) => {
    const cartId = this.getCartId(req);
    const { productId, quantity, comboId } = req.body;
    const cart = await this.service.addItem(cartId, productId, quantity || 1, comboId);
    return ApiResponse.success(res, cart, 'Item added to cart');
  };

  updateItem = async (req: Request, res: Response) => {
    const cartId = this.getCartId(req);
    const productId = String(req.params.productId);
    const { quantity, comboId } = req.body;
    const cart = await this.service.updateItemQuantity(cartId, productId, quantity, comboId);
    return ApiResponse.success(res, cart, 'Cart updated');
  };

  removeItem = async (req: Request, res: Response) => {
    const cartId = this.getCartId(req);
    const productId = String(req.params.productId);
    const comboId = (req.query.comboId as string) || req.body?.comboId;
    const cart = await this.service.removeItem(cartId, productId, comboId);
    return ApiResponse.success(res, cart, 'Item removed from cart');
  };

  applyCoupon = async (req: Request, res: Response) => {
    const cartId = this.getCartId(req);
    const { code } = req.body;
    const cart = await this.service.applyCoupon(cartId, code);
    return ApiResponse.success(res, cart, 'Coupon applied successfully');
  };

  removeCoupon = async (req: Request, res: Response) => {
    const cartId = this.getCartId(req);
    const cart = await this.service.removeCoupon(cartId);
    return ApiResponse.success(res, cart, 'Coupon removed');
  };

  clear = async (req: Request, res: Response) => {
    const cartId = this.getCartId(req);
    const cart = await this.service.clearCart(cartId);
    return ApiResponse.success(res, cart, 'Cart cleared');
  };
}
