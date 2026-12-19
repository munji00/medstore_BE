import { Request, Response, NextFunction } from 'express';
import { ComboService } from './combo.service.js';

export class ComboController {
  private service = new ComboService();

  getAll = async (req: Request, res: Response, NextFunction: NextFunction) => {
    try {
      const { productId, isActive, search } = req.query;
      const filter: any = {};
      if (productId) filter.productId = String(productId);
      if (isActive !== undefined) filter.isActive = isActive === 'true';
      if (search) filter.search = String(search);

      const data = await this.service.getCombos(filter);
      res.json({ success: true, count: data.length, data });
    } catch (e) {
      NextFunction(e);
    }
  };

  getById = async (req: Request, res: Response, NextFunction: NextFunction) => {
    try {
      const data = await this.service.getComboById(String(req.params.id));
      res.json({ success: true, data });
    } catch (e) {
      NextFunction(e);
    }
  };

  create = async (req: Request, res: Response, NextFunction: NextFunction) => {
    try {
      const adminName = (req as any).admin?.name || (req as any).user?.name || 'Admin User';
      const data = await this.service.createCombo(req.body, adminName);
      res.status(201).json({ success: true, message: 'Combo created successfully', data });
    } catch (e) {
      NextFunction(e);
    }
  };

  update = async (req: Request, res: Response, NextFunction: NextFunction) => {
    try {
      const adminName = (req as any).admin?.name || (req as any).user?.name || 'Admin User';
      const data = await this.service.updateCombo(String(req.params.id), req.body, adminName);
      res.json({ success: true, message: 'Combo updated successfully', data });
    } catch (e) {
      NextFunction(e);
    }
  };

  delete = async (req: Request, res: Response, NextFunction: NextFunction) => {
    try {
      const adminName = (req as any).admin?.name || (req as any).user?.name || 'Admin User';
      await this.service.deleteCombo(String(req.params.id), adminName);
      res.json({ success: true, message: 'Combo deleted successfully' });
    } catch (e) {
      NextFunction(e);
    }
  };
}
