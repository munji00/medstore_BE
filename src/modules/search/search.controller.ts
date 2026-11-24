import { Request, Response } from 'express';
import { SearchService } from './search.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';

export class SearchController {
  private service = new SearchService();

  search = async (req: Request, res: Response) => {
    const query = req.query.q as string;
    const result = await this.service.search(query);
    return ApiResponse.success(res, result);
  };

  suggestions = async (req: Request, res: Response) => {
    const query = req.query.q as string;
    const list = await this.service.getSuggestions(query);
    return ApiResponse.success(res, list);
  };
}
