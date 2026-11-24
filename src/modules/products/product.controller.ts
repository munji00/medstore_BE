import { Request, Response } from 'express';
import { ProductService } from './product.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';

export class ProductController {
  private service = new ProductService();

  getAll = async (req: Request, res: Response) => {
    const result = await this.service.getProducts(req.query);
    return ApiResponse.success(res, result.items, 'Products retrieved successfully', {
      total: result.total,
      page: result.page,
      limit: result.limit,
      totalPages: result.totalPages
    });
  };

  getOne = async (req: Request, res: Response) => {
    const idOrSlug = String(req.params.idOrSlug);
    const product = await this.service.getProductByIdOrSlug(idOrSlug);
    return ApiResponse.success(res, product);
  };

  create = async (req: Request, res: Response) => {
    const product = await this.service.createProduct(req.body);
    return ApiResponse.created(res, product, 'Product created successfully');
  };

  updateRating = async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const result = await this.service.updateRating(id, {
      ...req.body,
      adminName: (req as any).user?.name || 'Admin User'
    });
    return ApiResponse.success(res, result, 'Product rating updated and logged to audit trail');
  };
}
