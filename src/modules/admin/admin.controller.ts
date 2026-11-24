import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { AdminService } from './admin.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';
import { ENV } from '../../config/env.js';

export class AdminController {
  private service = new AdminService();

  login = async (req: Request, res: Response) => {
    const { username, password } = req.body;
    if (
      username === ENV.ADMIN_USERNAME &&
      password === ENV.ADMIN_PASSWORD
    ) {
      const token = jwt.sign(
        { id: 'admin-root', role: 'ADMIN', name: 'Admin User', username },
        ENV.JWT_SECRET,
        { expiresIn: '7d' }
      );
      return ApiResponse.success(res, { token, user: { username, role: 'ADMIN', name: 'Admin User' } }, 'Admin login successful');
    }
    return res.status(401).json({ success: false, message: 'Invalid admin username or password' });
  };

  getSettings = async (_req: Request, res: Response) => {
    const settings = await this.service.getSettings();
    return ApiResponse.success(res, settings);
  };

  updateSettings = async (req: Request, res: Response) => {
    const adminName = (req as any).user?.name || 'Admin User';
    const updated = await this.service.updateSettings(req.body, adminName);
    return ApiResponse.success(res, updated, 'Settings updated');
  };

  getAuditLogs = async (_req: Request, res: Response) => {
    const logs = await this.service.getAuditLogs();
    return ApiResponse.success(res, logs);
  };

  exportCsv = async (_req: Request, res: Response) => {
    const csv = await this.service.exportProductsCsv();
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="medstore-products.csv"');
    return res.send(csv);
  };

  importCsv = async (req: Request, res: Response) => {
    const adminName = (req as any).user?.name || 'Admin User';
    const { csvContent } = req.body;
    const result = await this.service.importProductsCsv(csvContent || '', adminName);
    return ApiResponse.success(res, result, 'Products imported successfully');
  };
}
