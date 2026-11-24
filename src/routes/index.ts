import { Router } from 'express';
import v1Routes from './v1.routes.js';

const router = Router();

// Health Check
router.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'medstore-backend-api',
    version: '1.0.0',
    uptime: process.uptime(),
    timestamp: new Date().toISOString()
  });
});

// v1 routes
router.use('/v1', v1Routes);

// Compatibility fallback for root /api calls from existing client
router.use('/', v1Routes);

export default router;
