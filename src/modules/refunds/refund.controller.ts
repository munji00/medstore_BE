import { Request, Response } from 'express';
import { RefundService } from './refund.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';

export class RefundController {
  private service = new RefundService();

  getAll = async (_req: Request, res: Response) => {
    const list = await this.service.getReturns();
    return ApiResponse.success(res, list);
  };

  create = async (req: Request, res: Response) => {
    const created = await this.service.createReturnRequest(req.body);
    return ApiResponse.created(res, created, 'Return request submitted successfully');
  };

  updateStatus = async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const { status, rejectionReason } = req.body;
    const adminName = (req as any).user?.name || 'Admin User';
    const updated = await this.service.updateReturnStatus(id, status, rejectionReason, adminName);
    return ApiResponse.success(res, updated, 'Return status updated');
  };
}
