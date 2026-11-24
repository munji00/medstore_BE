import { Request, Response, NextFunction } from 'express';
import { metrics } from './metrics.js';

export function tracingMiddleware(req: Request, res: Response, next: NextFunction) {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    const isError = res.statusCode >= 400;
    metrics.recordRequest(duration, isError);
  });
  next();
}
