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

  create = async (req: Request, res: Response) => {
    const { productId, userName, rating, text, title } = req.body;
    if (!productId || !userName || !rating || !text) {
      return res.status(400).json({ success: false, message: 'Missing required review fields: productId, userName, rating, text' });
    }
    const review = await this.service.addReview({
      productId,
      userName,
      rating: Number(rating),
      title,
      text,
      userId: (req as any).user?.id
    });
    return ApiResponse.created(res, review, 'Review submitted successfully');
  };

  markHelpful = async (req: Request, res: Response) => {
    const reviewId = String(req.params.id);
    const updated = await this.service.markHelpful(reviewId);
    return ApiResponse.success(res, updated, 'Review marked as helpful');
  };
}
