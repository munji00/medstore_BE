import { prisma } from '../../infrastructure/database/prisma.js';

export class ReviewRepository {
  async findByProductId(productId: string): Promise<any[]> {
    try {
      const items = await prisma.review.findMany({
        where: { productId, isHidden: false },
        orderBy: { createdAt: 'desc' }
      });
      return items || [];
    } catch (e) {
      console.error('Error finding reviews:', e);
      return [];
    }
  }

  async create(data: {
    productId: string;
    userName: string;
    rating: number;
    title?: string;
    text: string;
    userId?: string;
    images?: string[];
  }) {
    const review = await prisma.review.create({
      data: {
        productId: data.productId,
        userName: data.userName,
        rating: Math.max(1, Math.min(5, Math.round(data.rating))),
        title: data.title || null,
        text: data.text,
        userId: data.userId || null,
        images: Array.isArray(data.images) ? data.images : [],
        isVerified: true
      }
    });

    // Update product rating and review count
    try {
      const allReviews = await prisma.review.findMany({
        where: { productId: data.productId, isHidden: false }
      });
      const totalReviews = allReviews.length;
      const avgRating = totalReviews > 0
        ? parseFloat((allReviews.reduce((sum, r) => sum + r.rating, 0) / totalReviews).toFixed(1))
        : 5.0;

      await prisma.product.update({
        where: { id: data.productId },
        data: {
          rating: avgRating,
          reviewCount: totalReviews
        }
      });
    } catch (e) {
      console.error('Error updating product rating on new review:', e);
    }

    return review;
  }

  async incrementHelpful(reviewId: string) {
    try {
      return await prisma.review.update({
        where: { id: reviewId },
        data: { helpfulCount: { increment: 1 } }
      });
    } catch (e) {
      return null;
    }
  }
}
