import { Request, Response } from 'express';
import { OrderService } from './order.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';

export class OrderController {
  private service = new OrderService();

  getAll = async (req: Request, res: Response) => {
    const userId = req.query.all === 'true' ? undefined : ((req as any).user?.id || 'usr_1');
    const status = req.query.status as string;
    const orders = await this.service.getOrders(userId, status);
    return ApiResponse.success(res, orders);
  };

  getOne = async (req: Request, res: Response) => {
    const idOrNumber = String(req.params.idOrNumber);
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
}
