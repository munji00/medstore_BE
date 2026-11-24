import { Request, Response } from 'express';
import { ReviewService } from './review.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';

export class ReviewController {
  private service = new ReviewService();

  getByProduct = async (req: Request, res: Response) => {
    const productId = String(req.params.productId);
    const list = await this.service.getReviewsForProduct(productId);
    return ApiResponse.success(res, list);
  };
}
