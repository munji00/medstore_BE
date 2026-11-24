import { Request, Response } from 'express';
import { CategoryService } from './category.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';

export class CategoryController {
  private service = new CategoryService();

  getAll = async (_req: Request, res: Response) => {
    const list = await this.service.getCategories();
    return ApiResponse.success(res, list);
  };
}
