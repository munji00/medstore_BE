import { Response } from 'express';
import { AppError } from './app.error.js';

export function handleError(res: Response, err: any) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      message: err.message,
      code: err.code
    });
  }

  console.error('Unhandled server error:', err);
  return res.status(500).json({
    success: false,
    message: err.message || 'Internal server error'
  });
}
