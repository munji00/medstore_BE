import { Request, Response, NextFunction } from 'express';
import { ApiResponse } from '../../common/utils/api-response.js';
import { MediaService, mediaService } from './media.service.js';
import {
  MediaResourceTypeSchema,
  PresignMediaSchema,
  RegisterMediaSchema,
  ReorderMediaSchema,
  SafeResourceIdSchema,
  VerifyMediaSchema
} from './media.validation.js';

export class MediaController {
  constructor(private readonly service: MediaService = mediaService) {}

  presign = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = PresignMediaSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: parsed.error.issues[0]?.message || 'Invalid presign request',
          errors: parsed.error.issues
        });
      }

      const data = await this.service.generatePresignedUrls(parsed.data);
      return ApiResponse.success(res, data, 'Presigned upload URLs generated');
    } catch (err) {
      return next(err);
    }
  };

  verify = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = VerifyMediaSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: parsed.error.issues[0]?.message || 'Invalid verification payload',
          errors: parsed.error.issues
        });
      }

      const verified = await this.service.verifyUploadedAssets(parsed.data.assetIds);
      return ApiResponse.success(res, { assets: verified }, 'Uploaded media verified');
    } catch (err) {
      return next(err);
    }
  };

  register = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = RegisterMediaSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: parsed.error.issues[0]?.message || 'Invalid media registration payload',
          errors: parsed.error.issues
        });
      }

      const result = await this.service.registerAssets(parsed.data);
      return ApiResponse.success(res, result, 'Media assets registered');
    } catch (err) {
      return next(err);
    }
  };

  getForResource = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const typeParse = MediaResourceTypeSchema.safeParse(String(req.params.resourceType || '').toUpperCase());
      const idParse = SafeResourceIdSchema.safeParse(String(req.params.resourceId || ''));
      if (!typeParse.success || !idParse.success) {
        return res.status(400).json({
          success: false,
          message: 'Invalid resourceType or resourceId'
        });
      }

      const data = await this.service.getResourceMedia(typeParse.data, idParse.data);
      return ApiResponse.success(res, data);
    } catch (err) {
      return next(err);
    }
  };

  reorder = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const typeParse = MediaResourceTypeSchema.safeParse(String(req.params.resourceType || '').toUpperCase());
      const idParse = SafeResourceIdSchema.safeParse(String(req.params.resourceId || ''));
      if (!typeParse.success || !idParse.success) {
        return res.status(400).json({
          success: false,
          message: 'Invalid resourceType or resourceId'
        });
      }

      const parsed = ReorderMediaSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: parsed.error.issues[0]?.message || 'Invalid reorder payload'
        });
      }

      const data = await this.service.reorderResourceMedia(typeParse.data, idParse.data, parsed.data);
      return ApiResponse.success(res, data, 'Media order updated');
    } catch (err) {
      return next(err);
    }
  };

  remove = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const assetId = String(req.params.assetId || '').trim();
      if (!assetId) {
        return res.status(400).json({ success: false, message: 'Asset ID is required' });
      }

      const result = await this.service.deleteMediaAsset(assetId);
      return ApiResponse.success(res, result, 'Media asset deleted');
    } catch (err) {
      return next(err);
    }
  };

  cleanupOrphans = async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.cleanupOrphanedObjects(60);
      return ApiResponse.success(res, result, 'Orphaned R2 objects cleanup completed');
    } catch (err) {
      return next(err);
    }
  };
}
