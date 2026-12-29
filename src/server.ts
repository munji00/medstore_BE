import { app } from './app.js';
import { env } from './config/env.js';
import { logger } from './observability/logger.js';
import { connectRedis, disconnectRedis } from './infrastructure/redis/redis.js';
import { connectPrisma, disconnectPrisma } from './infrastructure/database/prisma.js';
import { ensureAdminCredentials } from './infrastructure/database/bootstrap-admin.js';
import { ensureReviewMediaSchema } from './infrastructure/database/ensure-schema.js';

async function bootstrap() {
  logger.info(`Starting MedStore Server in [${env.NODE_ENV}] mode...`);

  // Initialize DB and Redis connections
  const dbConnected = await connectPrisma();
  if (dbConnected) {
    await ensureReviewMediaSchema();
    await ensureAdminCredentials();
  }
  await connectRedis();

  const server = app.listen(env.PORT, () => {
    logger.info(`🚀 MedStore Backend Server listening on port ${env.PORT}`);
    logger.info(`👉 Health check: http://localhost:${env.PORT}/api/health`);
    logger.info(`👉 API Base: http://localhost:${env.PORT}/api/v1`);
    logger.info(`👉 Swagger UI: http://localhost:${env.PORT}/api-docs`);
  });

  const gracefulShutdown = async (signal: string) => {
    logger.info(`Received ${signal}. Gracefully shutting down...`);
    server.close(async () => {
      await disconnectRedis();
      await disconnectPrisma();
      logger.info('Server closed cleanly. Goodbye!');
      process.exit(0);
    });

    setTimeout(() => {
      logger.error('Force shutdown after timeout.');
      process.exit(1);
    }, 5000);
  };

  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
}

bootstrap().catch(err => {
  logger.error('Failed to start server:', err);
  process.exit(1);
});
