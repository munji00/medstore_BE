import { Request, Response } from 'express';
import { ImageService } from './image.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';

export class ImageController {
  private service = new ImageService();

  getForProduct = async (req: Request, res: Response) => {
    const productId = String(req.params.productId);
    const images = await this.service.getImagesForProduct(productId);
    return ApiResponse.success(res, images);
  };
}
