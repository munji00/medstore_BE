import { Request, Response, NextFunction } from 'express';
import { ReviewService } from './review.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';
import { prisma } from '../../infrastructure/database/prisma.js';
import { mediaService } from '../media/media.service.js';
import { PresignReviewMediaSchema, VerifyMediaSchema } from '../media/media.validation.js';

export class ReviewController {
  private service = new ReviewService();

  getByProduct = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const productId = String(req.params.productId);
      const list = await this.service.getReviewsForProduct(productId);
      return ApiResponse.success(res, list);
    } catch (err) {
      return next(err);
    }
  };

  presignMedia = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = PresignReviewMediaSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: parsed.error.issues[0]?.message || 'Invalid review media presign request',
          errors: parsed.error.issues
        });
      }

      const data = await mediaService.generatePresignedUrls({
        resourceType: 'REVIEW',
        resourceId: parsed.data.productId,
        isDraft: false,
        files: parsed.data.files
      });
      return ApiResponse.success(res, data, 'Presigned review upload URLs generated');
    } catch (err) {
      return next(err);
    }
  };

  verifyMedia = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = VerifyMediaSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: parsed.error.issues[0]?.message || 'Invalid review media verification payload',
          errors: parsed.error.issues
        });
      }

      // Guard: public review verification endpoint may ONLY verify REVIEW assets
      const assets = await prisma.mediaAsset.findMany({
        where: { id: { in: parsed.data.assetIds } },
        select: { id: true, resourceType: true }
      });
      if (assets.length !== parsed.data.assetIds.length || assets.some((a) => a.resourceType !== 'REVIEW')) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: Only review media assets can be verified from storefront'
        });
      }

      const verified = await mediaService.verifyUploadedAssets(parsed.data.assetIds);
      return ApiResponse.success(res, { assets: verified }, 'Review media verified');
    } catch (err) {
      return next(err);
    }
  };

  create = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { productId, userName, rating, text, title, images } = req.body;
      if (!productId || !userName || !rating || !text) {
        return res.status(400).json({
          success: false,
          message: 'Missing required review fields: productId, userName, rating, text'
        });
      }
      const review = await this.service.addReview({
        productId: String(productId).trim(),
        userName: String(userName).trim(),
        rating: Number(rating),
        title: typeof title === 'string' ? title.trim() : undefined,
        text: String(text).trim(),
        userId: (req as any).user?.id,
        images
      });
      return ApiResponse.created(res, review, 'Review submitted successfully');
    } catch (err) {
      return next(err);
    }
  };

  markHelpful = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const reviewId = String(req.params.id);
      const updated = await this.service.markHelpful(reviewId);
      return ApiResponse.success(res, updated, 'Review marked as helpful');
    } catch (err) {
      return next(err);
    }
  };
}
