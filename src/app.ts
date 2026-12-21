import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import swaggerUi from 'swagger-ui-express';
import { corsConfig } from './config/cors.config.js';
import { requestIdMiddleware } from './common/middleware/request-id.middleware.js';
import { errorMiddleware } from './common/middleware/error.middleware.js';
import routes from './routes/index.js';
import { shiprocketCatalogRouter, shiprocketWebhookRouter } from './modules/shiprocket/shiprocket.routes.js';
import { openApiSpec } from './docs/openapi.spec.js';
import { bigIntJsonReplacer } from './common/utils/json.js';
import { resolveUploadsDir } from './infrastructure/storage/local.storage.js';

export const app = express();

// Respect X-Forwarded-* headers when running behind Nginx/Caddy/Cloudflare on VPS
app.set('trust proxy', 1);

// Ensure Prisma BigInt fields (e.g. Shiprocket numeric IDs) serialize cleanly in all JSON responses
app.set('json replacer', bigIntJsonReplacer);

// Global Middleware
app.use(cors(corsConfig));
app.use(cookieParser());
app.use(express.json({
  limit: '25mb',
  verify: (req: any, _res, buf) => {
    if (buf && buf.length) {
      req.rawBody = buf;
    }
  }
}));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));
app.use(requestIdMiddleware);

// Swagger / OpenAPI Documentation
app.get('/api-docs.json', (_req, res) => res.json(openApiSpec));
app.get('/api/docs.json', (_req, res) => res.json(openApiSpec));
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openApiSpec, {
  explorer: true,
  customSiteTitle: 'MedStore & Shiprocket Checkout API Docs'
}));
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec, {
  explorer: true,
  customSiteTitle: 'MedStore & Shiprocket Checkout API Docs'
}));

// Shiprocket Custom Integration Root Endpoints
app.use('/catalog', shiprocketCatalogRouter);
app.use('/webhooks/shiprocket', shiprocketWebhookRouter);

// Serve uploaded product, banner, combo & category assets
app.use('/uploads', express.static(resolveUploadsDir()));

// API Routes
app.use('/api', routes);

// 404 Handler
app.use((_req, res) => {
  res.status(404).json({
    success: false,
    error: {
      code: 'ROUTE_NOT_FOUND',
      message: 'The requested resource does not exist on this server'
    }
  });
});

// Centralized Error Middleware
app.use(errorMiddleware);
