import { Request, Response } from 'express';
import { AnalyticsService } from './analytics.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';

export class AnalyticsController {
  private service = new AnalyticsService();

  getOverview = async (_req: Request, res: Response) => {
    const data = await this.service.getOverview();
    return ApiResponse.success(res, data);
  };
}
