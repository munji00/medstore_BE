import { Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { ENV } from '../../config/env.js';
import { AuthenticatedRequest } from './auth.middleware.js';

const ALLOWED_ADMIN_ROLES = new Set(['ADMIN', 'SUPER_ADMIN']);

export function requireAdminAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      message: 'Admin authentication required. Please log in.'
    });
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return res.status(401).json({
      success: false,
      message: 'Admin authentication token missing.'
    });
  }

  try {
    const decoded = jwt.verify(token, ENV.JWT_SECRET) as any;
    const role = String(decoded?.role || '').toUpperCase();
    if (!ALLOWED_ADMIN_ROLES.has(role)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Administrator permissions required.'
      });
    }
    req.user = decoded;
    return next();
  } catch {
    return res.status(401).json({
      success: false,
      message: 'Invalid or expired admin session token.'
    });
  }
}
