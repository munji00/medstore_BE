import { Request, Response, NextFunction } from 'express';
import { AppError } from '../errors/app.error.js';

export function errorMiddleware(err: any, req: Request, res: Response, next: NextFunction) {
  const statusCode = err instanceof AppError ? err.statusCode : 500;
  const message = err.message || 'Internal server error occurred';

  console.error(`[Error] ${req.method} ${req.url}:`, err.stack || err);

  res.status(statusCode).json({
    success: false,
    message,
    code: err.code || 'INTERNAL_ERROR',
    timestamp: new Date().toISOString()
  });
}
