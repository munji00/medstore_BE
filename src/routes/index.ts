import { Router } from 'express';
import v1Routes from './v1.routes.js';
import { isRedisConnected } from '../infrastructure/redis/redis.js';
import { isDatabaseConnected } from '../infrastructure/database/prisma.js';
import { r2StorageService } from '../infrastructure/storage/index.js';

const router = Router();

// Health Check
router.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'medstore-backend-api',
    version: '1.0.0',
    uptime: process.uptime(),
    redis: isRedisConnected() ? 'connected' : 'memory_fallback',
    database: isDatabaseConnected() ? 'connected' : 'disconnected',
    storage: r2StorageService.isConfigured() ? 'r2' : 'local',
    timestamp: new Date().toISOString()
  });
});

// v1 routes
router.use('/v1', v1Routes);

// Compatibility fallback for root /api calls from existing client
router.use('/', v1Routes);

export default router;
