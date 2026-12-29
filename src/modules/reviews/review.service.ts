import { ReviewRepository } from './review.repository.js';
import { cache } from '../../infrastructure/redis/cache.js';
import { RedisKeys } from '../../infrastructure/redis/keys.js';
import { resolvePublicMediaUrl } from '../../infrastructure/storage/media-url.js';
import { mediaService } from '../media/media.service.js';

function mapReviewWithMediaUrls(review: any) {
  if (!review) return review;
  return {
    ...review,
    images: Array.isArray(review.images)
      ? review.images.map((img: string) => resolvePublicMediaUrl(img)).filter(Boolean)
      : []
  };
}

export class ReviewService {
  private repo = new ReviewRepository();

  async getReviewsForProduct(productId: string) {
    const items = await this.repo.findByProductId(productId);
    return items.map(mapReviewWithMediaUrls);
  }

  async addReview(data: {
    productId: string;
    userName: string;
    rating: number;
    title?: string;
    text: string;
    userId?: string;
    images?: unknown;
  }) {
    const normalizedImages = await mediaService.normalizeAndValidateReviewImages(
      data.productId,
      data.images
    );

    const review = await this.repo.create({
      productId: data.productId,
      userName: data.userName,
      rating: data.rating,
      title: data.title,
      text: data.text,
      userId: data.userId,
      images: normalizedImages
    });

    if (normalizedImages.length > 0 && review?.id) {
      await mediaService.linkVerifiedReviewAssets(data.productId, review.id, normalizedImages);
    }

    await cache.del(RedisKeys.product(data.productId));
    await cache.delByPrefix('catalog:product');
    return mapReviewWithMediaUrls(review);
  }

  async markHelpful(reviewId: string) {
    return this.repo.incrementHelpful(reviewId);
  }
}
