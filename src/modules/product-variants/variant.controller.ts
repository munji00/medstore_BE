import { Request, Response } from 'express';
import { VariantService } from './variant.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';

export class VariantController {
  private service = new VariantService();

  getByProduct = async (req: Request, res: Response) => {
    const productId = String(req.params.productId);
    const variants = await this.service.getVariantsByProduct(productId);
    return ApiResponse.success(res, variants);
  };
}
