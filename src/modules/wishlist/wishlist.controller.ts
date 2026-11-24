import { Request, Response } from 'express';
import { WishlistService } from './wishlist.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';

export class WishlistController {
  private service = new WishlistService();

  private getUserId(req: Request): string {
    return (req as any).user?.id || (req.headers['x-session-id'] as string) || 'usr_1';
  }

  get = async (req: Request, res: Response) => {
    const userId = this.getUserId(req);
    const products = await this.service.getWishlist(userId);
    return ApiResponse.success(res, products);
  };

  toggle = async (req: Request, res: Response) => {
    const userId = this.getUserId(req);
    const { productId } = req.body;
    const result = await this.service.toggleWishlist(userId, productId);
    return ApiResponse.success(res, result, result.added ? 'Added to wishlist' : 'Removed from wishlist');
  };
}
