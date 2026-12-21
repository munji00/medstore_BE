import { Request, Response } from 'express';
import { BrandService } from './brand.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';

export class BrandController {
  private service = new BrandService();

  getAll = async (_req: Request, res: Response) => {
    const list = await this.service.getBrands();
    return ApiResponse.success(res, list);
  };

  getById = async (req: Request, res: Response) => {
    const brand = await this.service.getBrandById(String(req.params.id));
    if (!brand) {
      return res.status(404).json({ success: false, message: 'Brand not found' });
    }
    return ApiResponse.success(res, brand);
  };

  create = async (req: Request, res: Response) => {
    const { name } = req.body || {};
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ success: false, message: 'Brand name is required' });
    }
    try {
      const created = await this.service.createBrand(req.body);
      return ApiResponse.created(res, created, 'Brand created successfully');
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err.message || 'Error creating brand' });
    }
  };

  update = async (req: Request, res: Response) => {
    try {
      const updated = await this.service.updateBrand(String(req.params.id), req.body || {});
      return ApiResponse.success(res, updated, 'Brand updated successfully');
    } catch (err: any) {
      const status = err.message === 'Brand not found' ? 404 : 500;
      return res.status(status).json({ success: false, message: err.message || 'Error updating brand' });
    }
  };

  delete = async (req: Request, res: Response) => {
    try {
      const result = await this.service.deleteBrand(String(req.params.id));
      return ApiResponse.success(res, result, 'Brand deleted successfully');
    } catch (err: any) {
      const status = err.message === 'Brand not found' ? 404 : 400;
      return res.status(status).json({ success: false, message: err.message || 'Error deleting brand' });
    }
  };
}
