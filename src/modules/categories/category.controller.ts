import { Request, Response } from 'express';
import { CategoryService } from './category.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';

export class CategoryController {
  private service = new CategoryService();

  getAll = async (req: Request, res: Response) => {
    const includeHidden = req.query.includeHidden === 'true';
    const list = await this.service.getCategories(includeHidden);
    return ApiResponse.success(res, list);
  };

  getById = async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const category = await this.service.getCategoryById(id);
    if (!category) {
      return res.status(404).json({ success: false, message: 'Category not found' });
    }
    return ApiResponse.success(res, category);
  };

  create = async (req: Request, res: Response) => {
    const { name } = req.body;
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ success: false, message: 'Category name is required' });
    }

    try {
      const adminName = (req as any).user?.name || 'Admin';
      const created = await this.service.createCategory(req.body, adminName);
      return ApiResponse.created(res, created, 'Category created successfully');
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err.message || 'Error creating category' });
    }
  };

  update = async (req: Request, res: Response) => {
    const id = String(req.params.id);
    try {
      const adminName = (req as any).user?.name || 'Admin';
      const updated = await this.service.updateCategory(id, req.body, adminName);
      return ApiResponse.success(res, updated, 'Category updated successfully');
    } catch (err: any) {
      const status = err.message === 'Category not found' ? 404 : 500;
      return res.status(status).json({ success: false, message: err.message || 'Error updating category' });
    }
  };

  delete = async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const reassignTo = req.query.reassignTo ? String(req.query.reassignTo) : undefined;
    try {
      const adminName = (req as any).user?.name || 'Admin';
      const result = await this.service.deleteCategory(id, reassignTo, adminName);
      return ApiResponse.success(res, result, 'Category deleted successfully');
    } catch (err: any) {
      return res.status(400).json({ success: false, message: err.message || 'Error deleting category' });
    }
  };
}
