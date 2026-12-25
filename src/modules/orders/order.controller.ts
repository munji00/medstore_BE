import { Request, Response } from 'express';
import { OrderService } from './order.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';
import { shiprocketFulfillmentService } from '../shipping/shiprocket-fulfillment.service.js';

export class OrderController {
  private service = new OrderService();

  getAll = async (req: Request, res: Response) => {
    const authUser = (req as any).user;
    const role = String(authUser?.role || '').toUpperCase();
    const isAdmin = role === 'ADMIN' || role === 'SUPER_ADMIN';
    const allowAll = req.query.all === 'true' && isAdmin;
    const userId = allowAll ? undefined : authUser?.id;

    const rawOrderNumbers = typeof req.query.orderNumbers === 'string' ? req.query.orderNumbers : '';
    const orderNumbers = rawOrderNumbers
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 50);

    const status = typeof req.query.status === 'string' ? req.query.status : undefined;

    if (!allowAll && !userId && orderNumbers.length === 0) {
      return ApiResponse.success(res, []);
    }

    const orders = await this.service.getOrders(userId, status, orderNumbers, allowAll);
    return ApiResponse.success(res, orders);
  };

  getOne = async (req: Request, res: Response) => {
    const idOrNumber = String(req.params.idOrNumber || '').trim().replace(/^#/, '');
    const order = await this.service.getOrder(idOrNumber);
    return ApiResponse.success(res, order);
  };

  cancel = async (req: Request, res: Response) => {
    const idOrNumber = String(req.params.idOrNumber);
    const { reason } = req.body;
    const adminName = (req as any).user?.name || 'Admin User';
    const order = await this.service.cancelOrder(idOrNumber, reason, adminName);
    return ApiResponse.success(res, order, 'Order cancelled successfully');
  };

  getInvoice = async (req: Request, res: Response) => {
    const idOrNumber = String(req.params.idOrNumber);
    const invoice = await this.service.getInvoiceData(idOrNumber);
    return ApiResponse.success(res, invoice);
  };

  refreshTracking = async (req: Request, res: Response) => {
    const idOrNumber = String(req.params.idOrNumber || '').trim().replace(/^#/, '');
    const result = await shiprocketFulfillmentService.refreshTracking(idOrNumber);
    const order = await this.service.getOrder(idOrNumber);
    return ApiResponse.success(
      res,
      { ...result, order },
      result.message || 'Tracking status updated'
    );
  };
}
