import { ReviewRepository } from './review.repository.js';

export class ReviewService {
  private repo = new ReviewRepository();

  async getReviewsForProduct(productId: string) {
    return this.repo.findByProductId(productId);
  }
}
