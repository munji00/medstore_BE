import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { AdminService } from './admin.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';
import { ENV } from '../../config/env.js';
import { prisma } from '../../infrastructure/database/prisma.js';
import { verifyAdminPassword } from '../../infrastructure/database/bootstrap-admin.js';

export class AdminController {
  private service = new AdminService();

  login = async (req: Request, res: Response) => {
    const { username, password } = req.body || {};
    let isValid = false;
    let adminId = 'admin-root';
    let adminName = 'Admin User';

    try {
      const [userSetting, passSetting, adminUser] = await Promise.all([
        prisma.setting.findUnique({ where: { key: 'admin_username' } }),
        prisma.setting.findUnique({ where: { key: 'admin_password_hash' } }),
        prisma.user.findFirst({ where: { role: 'ADMIN' } })
      ]);

      if (adminUser) {
        adminId = adminUser.id;
        adminName = adminUser.name || adminName;
      }

      if (userSetting && passSetting) {
        isValid = username === userSetting.value && verifyAdminPassword(String(password || ''), passSetting.value);
      } else {
        isValid = username === ENV.ADMIN_USERNAME && password === ENV.ADMIN_PASSWORD;
      }
    } catch {
      isValid = username === ENV.ADMIN_USERNAME && password === ENV.ADMIN_PASSWORD;
    }

    if (isValid) {
      const token = jwt.sign(
        { id: adminId, role: 'ADMIN', name: adminName, username },
        ENV.JWT_SECRET,
        { expiresIn: '7d' }
      );
      return ApiResponse.success(res, { token, user: { id: adminId, username, role: 'ADMIN', name: adminName } }, 'Admin login successful');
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

  getAnalytics = async (req: Request, res: Response) => {
    try {
      const range = typeof req.query.range === 'string' ? req.query.range : '30d';
      const stats = await this.service.getAnalytics(range);
      return res.json({ success: true, data: stats });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err.message });
    }
  };

  getProducts = async (req: Request, res: Response) => {
    try {
      const result = await this.service.getProducts(req.query);
      return res.json({
        success: true,
        data: result.data,
        total: result.total,
        page: result.page,
        limit: result.limit
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err.message || 'Failed to query products' });
    }
  };

  createProduct = async (req: Request, res: Response) => {
    const body = req.body;
    if (!body.name || !body.price || !body.category) {
      return res.status(400).json({ success: false, message: 'Name, price, and category are required.' });
    }
    try {
      const adminName = (req as any).user?.name || 'Admin';
      const newProduct = await this.service.createProduct(body, adminName);
      return res.status(201).json({ success: true, data: newProduct });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err.message || 'Failed to create product' });
    }
  };

  updateProduct = async (req: Request, res: Response) => {
    const id = req.params.id as string;
    try {
      const adminName = (req as any).user?.name || 'Admin';
      const updatedProduct = await this.service.updateProduct(id, req.body, adminName);
      return res.json({ success: true, data: updatedProduct });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err.message || 'Failed to update product' });
    }
  };

  deleteProduct = async (req: Request, res: Response) => {
    const id = req.params.id as string;
    try {
      const adminName = (req as any).user?.name || 'Admin';
      await this.service.deleteProduct(id, adminName);
      return res.json({ success: true, message: 'Product deleted permanently.' });
    } catch (err: any) {
      const status = err.message === 'Product not found' ? 404 : 500;
      return res.status(status).json({ success: false, message: err.message });
    }
  };

  updateRating = async (req: Request, res: Response) => {
    const id = req.params.id as string;
    try {
      const adminName = (req as any).user?.name || 'Admin';
      const result = await this.service.updateRating(id, req.body, adminName);
      return res.json({
        success: true,
        message: 'Product rating updated and audited successfully.',
        data: result
      });
    } catch (err: any) {
      return res.status(400).json({ success: false, message: err.message });
    }
  };

  getOrders = async (req: Request, res: Response) => {
    try {
      const result = await this.service.getOrders(req.query);
      return res.json({
        success: true,
        data: result.data,
        total: result.total,
        page: result.page,
        limit: result.limit
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err.message });
    }
  };

  cancelOrder = async (req: Request, res: Response) => {
    const id = req.params.id as string;
    try {
      const adminName = (req as any).user?.name || 'Admin';
      const order = await this.service.cancelOrder(id, req.body, adminName);
      return res.json({
        success: true,
        message: `Order ${order.orderNumber} cancelled successfully.`,
        data: order
      });
    } catch (err: any) {
      return res.status(400).json({ success: false, message: err.message });
    }
  };

  getOrderCouriers = async (req: Request, res: Response) => {
    const id = req.params.id as string;
    try {
      const data = await this.service.getOrderCouriers(id);
      return res.json({ success: true, data });
    } catch (err: any) {
      return res.status(400).json({ success: false, message: err.message });
    }
  };

  shipOrder = async (req: Request, res: Response) => {
    const id = req.params.id as string;
    try {
      const adminName = (req as any).user?.name || 'Admin';
      const result = await this.service.shipOrder(id, req.body || {}, adminName);
      return res.json({
        success: true,
        message: result.awbNumber
          ? `Shipment created with AWB ${result.awbNumber}`
          : `Shiprocket order ${result.srShippingOrderId} created (AWB pending).`,
        data: result
      });
    } catch (err: any) {
      return res.status(400).json({ success: false, message: err.message });
    }
  };

  refreshOrderTracking = async (req: Request, res: Response) => {
    const id = req.params.id as string;
    try {
      const result = await this.service.refreshOrderTracking(id);
      return res.json({
        success: true,
        message: result.message || 'Tracking refreshed.',
        data: result
      });
    } catch (err: any) {
      return res.status(400).json({ success: false, message: err.message });
    }
  };

  getOrderLabel = async (req: Request, res: Response) => {
    const id = req.params.id as string;
    try {
      const result = await this.service.getOrderLabel(id);
      return res.json({ success: true, data: result });
    } catch (err: any) {
      return res.status(400).json({ success: false, message: err.message });
    }
  };

  getCoupons = async (_req: Request, res: Response) => {
    try {
      const coupons = await this.service.getCoupons();
      return res.json({ success: true, data: coupons });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err.message });
    }
  };

  createCoupon = async (req: Request, res: Response) => {
    try {
      const adminName = (req as any).user?.name || 'Admin';
      const coupon = await this.service.createCoupon(req.body, adminName);
      return res.status(201).json({ success: true, data: coupon });
    } catch (err: any) {
      return res.status(400).json({ success: false, message: err.message });
    }
  };

  updateCoupon = async (req: Request, res: Response) => {
    const id = req.params.id as string;
    try {
      const coupon = await this.service.updateCoupon(id, req.body);
      return res.json({ success: true, data: coupon });
    } catch (err: any) {
      return res.status(404).json({ success: false, message: err.message });
    }
  };

  deleteCoupon = async (req: Request, res: Response) => {
    const id = req.params.id as string;
    try {
      await this.service.deleteCoupon(id);
      return res.json({ success: true, message: 'Coupon deleted.' });
    } catch (err: any) {
      return res.status(404).json({ success: false, message: err.message });
    }
  };

  getReturns = async (_req: Request, res: Response) => {
    try {
      const returns = await this.service.getReturns();
      return res.json({ success: true, data: returns });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err.message });
    }
  };

  approveReturn = async (req: Request, res: Response) => {
    const id = req.params.id as string;
    try {
      const adminName = (req as any).user?.name || 'Admin';
      const ret = await this.service.approveReturn(id, adminName);
      return res.json({ success: true, message: 'Return request approved.', data: ret });
    } catch (err: any) {
      return res.status(404).json({ success: false, message: err.message });
    }
  };

  rejectReturn = async (req: Request, res: Response) => {
    const id = req.params.id as string;
    const { reason } = req.body;
    try {
      const adminName = (req as any).user?.name || 'Admin';
      const ret = await this.service.rejectReturn(id, reason, adminName);
      return res.json({ success: true, message: 'Return request rejected.', data: ret });
    } catch (err: any) {
      return res.status(404).json({ success: false, message: err.message });
    }
  };

  upload = async (req: Request, res: Response) => {
    try {
      const { data, fileName = 'product.jpg', mimeType = 'image/jpeg', prefix, folder = 'products' } = req.body;
      const url = await this.service.uploadFile(data, fileName, mimeType, prefix, folder);
      return res.json({ success: true, url });
    } catch (err: any) {
      return res.status(400).json({ success: false, message: err.message });
    }
  };

  getBanners = async (_req: Request, res: Response) => {
    try {
      const banners = await this.service.getBanners();
      return res.json({ success: true, data: banners });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err.message });
    }
  };

  createBanner = async (req: Request, res: Response) => {
    try {
      const adminName = (req as any).user?.name || 'Admin';
      const banner = await this.service.createBanner(req.body, adminName);
      return res.status(201).json({ success: true, data: banner });
    } catch (err: any) {
      return res.status(400).json({ success: false, message: err.message });
    }
  };

  updateBanner = async (req: Request, res: Response) => {
    const id = req.params.id as string;
    try {
      const adminName = (req as any).user?.name || 'Admin';
      const banner = await this.service.updateBanner(id, req.body, adminName);
      return res.json({ success: true, data: banner });
    } catch (err: any) {
      return res.status(404).json({ success: false, message: err.message });
    }
  };

  deleteBanner = async (req: Request, res: Response) => {
    const id = req.params.id as string;
    try {
      const adminName = (req as any).user?.name || 'Admin';
      await this.service.deleteBanner(id, adminName);
      return res.json({ success: true, message: 'Banner deleted.' });
    } catch (err: any) {
      return res.status(404).json({ success: false, message: err.message });
    }
  };

  getNotices = async (_req: Request, res: Response) => {
    try {
      const notices = await this.service.getNotices();
      return res.json({ success: true, data: notices });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err.message });
    }
  };

  createNotice = async (req: Request, res: Response) => {
    try {
      const adminName = (req as any).user?.name || 'Admin';
      const notice = await this.service.createNotice(req.body, adminName);
      return res.status(201).json({ success: true, data: notice });
    } catch (err: any) {
      return res.status(400).json({ success: false, message: err.message });
    }
  };

  updateNotice = async (req: Request, res: Response) => {
    const id = req.params.id as string;
    try {
      const adminName = (req as any).user?.name || 'Admin';
      const notice = await this.service.updateNotice(id, req.body, adminName);
      return res.json({ success: true, data: notice });
    } catch (err: any) {
      return res.status(404).json({ success: false, message: err.message });
    }
  };

  deleteNotice = async (req: Request, res: Response) => {
    const id = req.params.id as string;
    try {
      const adminName = (req as any).user?.name || 'Admin';
      await this.service.deleteNotice(id, adminName);
      return res.json({ success: true, message: 'Notice deleted.' });
    } catch (err: any) {
      return res.status(404).json({ success: false, message: err.message });
    }
  };
}
