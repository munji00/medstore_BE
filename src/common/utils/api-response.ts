import { Response } from 'express';

export class ApiResponse {
  static success<T>(
    res: Response,
    data: T,
    message?: string,
    metaOrStatusCode?: any,
    statusCode: number = 200
  ) {
    let meta: any = undefined;
    let status = statusCode;

    if (typeof metaOrStatusCode === 'number') {
      status = metaOrStatusCode;
    } else if (metaOrStatusCode && typeof metaOrStatusCode === 'object') {
      meta = metaOrStatusCode;
    }

    const payload: any = {
      success: true,
      message,
      data
    };
    if (meta) {
      payload.meta = meta;
    }

    return res.status(status).json(payload);
  }

  static created<T>(res: Response, data: T, message?: string, meta?: any) {
    return ApiResponse.success(res, data, message, meta, 201);
  }

  static paginated<T>(
    res: Response,
    data: T[],
    total: number,
    page: number,
    limit: number,
    message?: string
  ) {
    return res.status(200).json({
      success: true,
      message,
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasNext: page * limit < total,
        hasPrev: page > 1
      }
    });
  }

  static error(res: Response, message: string, statusCode: number = 400, code?: string) {
    return res.status(statusCode).json({
      success: false,
      message,
      code
    });
  }
}
