import { ReviewRepository } from './review.repository.js';
import { cache } from '../../infrastructure/redis/cache.js';
import { RedisKeys } from '../../infrastructure/redis/keys.js';

export class ReviewService {
  private repo = new ReviewRepository();

  async getReviewsForProduct(productId: string) {
    return this.repo.findByProductId(productId);
  }

  async addReview(data: {
    productId: string;
    userName: string;
    rating: number;
    title?: string;
    text: string;
    userId?: string;
  }) {
    const review = await this.repo.create(data);
    await cache.del(RedisKeys.product(data.productId));
    await cache.delByPrefix('catalog:product');
    return review;
  }

  async markHelpful(reviewId: string) {
    return this.repo.incrementHelpful(reviewId);
  }
}
