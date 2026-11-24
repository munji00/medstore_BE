import { Request, Response } from 'express';
import { BrandService } from './brand.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';

export class BrandController {
  private service = new BrandService();

  getAll = async (_req: Request, res: Response) => {
    const list = await this.service.getBrands();
    return ApiResponse.success(res, list);
  };
}
