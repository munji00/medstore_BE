import dotenv from 'dotenv';
dotenv.config();

export const ENV = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: parseInt(process.env.PORT || '5000', 10),
  API_PREFIX: process.env.API_PREFIX || '/api/v1',
  DATABASE_URL: process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/medstore?schema=public',
  REDIS_HOST: process.env.REDIS_HOST || 'localhost',
  REDIS_PORT: parseInt(process.env.REDIS_PORT || '6379', 10),
  REDIS_PASSWORD: process.env.REDIS_PASSWORD || undefined,
  REDIS_DB: parseInt(process.env.REDIS_DB || '0', 10),
  JWT_SECRET: process.env.JWT_SECRET || 'medstore_secret_jwt_2026',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '30d',
  ADMIN_USERNAME: process.env.ADMIN_USERNAME || 'admin',
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || 'admin@medstore2026',
  CORS_ORIGIN: (process.env.CORS_ORIGIN || 'http://localhost:3000,http://localhost:3001,http://localhost:5173').split(','),
  DEFAULT_DELIVERY_FEE: parseInt(process.env.DEFAULT_DELIVERY_FEE || '40', 10),
  FREE_DELIVERY_THRESHOLD: parseInt(process.env.FREE_DELIVERY_THRESHOLD || '500', 10),
  COD_FEE: parseInt(process.env.COD_FEE || '49', 10),
  MAX_COD_ORDER_VALUE: parseInt(process.env.MAX_COD_ORDER_VALUE || '5000', 10),
  DEFAULT_RETURN_WINDOW_DAYS: parseInt(process.env.DEFAULT_RETURN_WINDOW_DAYS || '7', 10)
};

export const env = ENV;
