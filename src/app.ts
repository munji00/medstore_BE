import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { corsConfig } from './config/cors.config.js';
import { requestIdMiddleware } from './common/middleware/request-id.middleware.js';
import { errorMiddleware } from './common/middleware/error.middleware.js';
import routes from './routes/index.js';

export const app = express();

// Global Middleware
app.use(cors(corsConfig));
app.use(cookieParser());
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));
app.use(requestIdMiddleware);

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
