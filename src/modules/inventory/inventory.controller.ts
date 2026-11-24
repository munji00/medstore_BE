import { Request, Response } from 'express';
import { InventoryService } from './inventory.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';

export class InventoryController {
  private service = new InventoryService();

  getSummary = async (_req: Request, res: Response) => {
    const summary = await this.service.getInventorySummary();
    return ApiResponse.success(res, summary);
  };
}
