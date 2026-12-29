import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

export const ENV = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: parseInt(process.env.PORT || '5000', 10),
  API_PREFIX: process.env.API_PREFIX || '/api/v1',
  DATABASE_URL: process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/medstore?schema=public',
  REDIS_URL: process.env.REDIS_URL || '',
  REDIS_HOST: process.env.REDIS_HOST || 'localhost',
  REDIS_PORT: parseInt(process.env.REDIS_PORT || '6379', 10),
  REDIS_PASSWORD: process.env.REDIS_PASSWORD || undefined,
  REDIS_DB: parseInt(process.env.REDIS_DB || '0', 10),
  JWT_SECRET: process.env.JWT_SECRET || 'medstore_secret_jwt_2026',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '30d',
  ADMIN_USERNAME: process.env.ADMIN_USERNAME || 'admin',
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || 'admin@medstore2026',
  ADMIN_EMAIL: process.env.ADMIN_EMAIL || 'admin@medstore.com',
  ADMIN_MOBILE: process.env.ADMIN_MOBILE || '+919999999999',
  CORS_ORIGIN: (process.env.CORS_ORIGIN || 'http://localhost:3000,http://localhost:3001,http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  DEFAULT_DELIVERY_FEE: parseInt(process.env.DEFAULT_DELIVERY_FEE || '40', 10),
  FREE_DELIVERY_THRESHOLD: parseInt(process.env.FREE_DELIVERY_THRESHOLD || '500', 10),
  COD_FEE: parseInt(process.env.COD_FEE || '49', 10),
  MAX_COD_ORDER_VALUE: parseInt(process.env.MAX_COD_ORDER_VALUE || '5000', 10),
  DEFAULT_RETURN_WINDOW_DAYS: parseInt(process.env.DEFAULT_RETURN_WINDOW_DAYS || '7', 10),
  // SMS Notification & Provider Configuration
  SMS_PROVIDER: (process.env.SMS_PROVIDER || 'mock').toLowerCase(),
  FAST2SMS_API_KEY: process.env.FAST2SMS_API_KEY || '',
  FAST2SMS_BASE_URL: process.env.FAST2SMS_BASE_URL || 'https://www.fast2sms.com',
  FAST2SMS_ROUTE: process.env.FAST2SMS_ROUTE || 'q',
  SMS_REQUEST_TIMEOUT_MS: parseInt(process.env.SMS_REQUEST_TIMEOUT_MS || '10000', 10),
  // OTP Security & Throttling Configuration
  OTP_EXPIRY_SECONDS: parseInt(process.env.OTP_EXPIRY_SECONDS || '300', 10),
  OTP_MAX_ATTEMPTS: parseInt(process.env.OTP_MAX_ATTEMPTS || '5', 10),
  OTP_RESEND_COOLDOWN_SECONDS: parseInt(process.env.OTP_RESEND_COOLDOWN_SECONDS || '60', 10),
  OTP_RATE_LIMIT_MAX_PER_HOUR: parseInt(process.env.OTP_RATE_LIMIT_MAX_PER_HOUR || '5', 10),
  // Shiprocket Checkout (Fastrr) Integration Configuration
  SHIPROCKET_ENV: ((process.env.SHIPROCKET_ENV || 'staging').toLowerCase() === 'production' ? 'production' : 'staging') as 'staging' | 'production',
  SHIPROCKET_BASE_URL: process.env.SHIPROCKET_BASE_URL || (
    (process.env.SHIPROCKET_ENV || 'staging').toLowerCase() === 'production'
      ? 'https://checkout-api.shiprocket.com'
      : 'https://fastrr-api-dev.pickrr.com'
  ),
  SHIPROCKET_API_KEY: process.env.SHIPROCKET_API_KEY || '',
  SHIPROCKET_API_SECRET: process.env.SHIPROCKET_API_SECRET || '',
  SHIPROCKET_WEBHOOK_SECRET: process.env.SHIPROCKET_WEBHOOK_SECRET || process.env.SHIPROCKET_API_SECRET || '',
  SHIPROCKET_CHECKOUT_ENABLED: process.env.SHIPROCKET_CHECKOUT_ENABLED !== 'false',
  SHIPROCKET_REQUEST_TIMEOUT_MS: parseInt(process.env.SHIPROCKET_REQUEST_TIMEOUT_MS || '15000', 10),
  SHIPROCKET_REQUIRE_WEBHOOK_HMAC: process.env.SHIPROCKET_REQUIRE_WEBHOOK_HMAC === 'true',
  SHIPROCKET_API_EMAIL: process.env.SHIPROCKET_API_EMAIL || '',
  SHIPROCKET_API_PASSWORD: process.env.SHIPROCKET_API_PASSWORD || '',
  SHIPROCKET_SHIPPING_BASE_URL: (process.env.SHIPROCKET_SHIPPING_BASE_URL || 'https://apiv2.shiprocket.in/v1/external').replace(/\/$/, ''),
  SHIPROCKET_PICKUP_LOCATION: process.env.SHIPROCKET_PICKUP_LOCATION || 'Primary',
  SHIPROCKET_PICKUP_PINCODE: process.env.SHIPROCKET_PICKUP_PINCODE || '',
  SHIPROCKET_TRACKING_WEBHOOK_TOKEN: process.env.SHIPROCKET_TRACKING_WEBHOOK_TOKEN || '',
  SHIPROCKET_REQUIRE_TRACKING_TOKEN: process.env.SHIPROCKET_REQUIRE_TRACKING_TOKEN !== 'false',
  SHIPROCKET_DEFAULT_WEIGHT_KG: Math.max(0.1, parseFloat(process.env.SHIPROCKET_DEFAULT_WEIGHT_KG || '0.5') || 0.5),
  SHIPROCKET_DEFAULT_LENGTH_CM: Math.max(1, parseFloat(process.env.SHIPROCKET_DEFAULT_LENGTH_CM || '20') || 20),
  SHIPROCKET_DEFAULT_BREADTH_CM: Math.max(1, parseFloat(process.env.SHIPROCKET_DEFAULT_BREADTH_CM || '15') || 15),
  SHIPROCKET_DEFAULT_HEIGHT_CM: Math.max(1, parseFloat(process.env.SHIPROCKET_DEFAULT_HEIGHT_CM || '10') || 10),
  PUBLIC_ASSET_BASE_URL: (process.env.PUBLIC_ASSET_BASE_URL || `http://localhost:${process.env.PORT || '5000'}`).replace(/\/$/, ''),
  CLIENT_APP_URL: (process.env.CLIENT_APP_URL || 'http://localhost:3000').replace(/\/$/, ''),
  // Cloudflare R2 Storage Configuration
  STORAGE_PROVIDER: (process.env.STORAGE_PROVIDER || (
    process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY && process.env.R2_BUCKET_NAME ? 'r2' : 'local'
  )).toLowerCase(),
  R2_ACCOUNT_ID: (process.env.R2_ACCOUNT_ID || '').trim(),
  R2_ACCESS_KEY_ID: (process.env.R2_ACCESS_KEY_ID || '').trim(),
  R2_SECRET_ACCESS_KEY: (process.env.R2_SECRET_ACCESS_KEY || '').trim(),
  R2_BUCKET_NAME: (process.env.R2_BUCKET_NAME || 'sidherbs-media').trim(),
  R2_ENDPOINT: (
    process.env.R2_ENDPOINT ||
    (process.env.R2_ACCOUNT_ID ? `https://${process.env.R2_ACCOUNT_ID.trim()}.r2.cloudflarestorage.com` : '')
  ).trim().replace(/\/+$/, ''),
  R2_PUBLIC_BASE_URL: (process.env.R2_PUBLIC_BASE_URL || '').trim().replace(/\/+$/, ''),
  R2_PRESIGN_EXPIRES_SECONDS: Math.max(60, Math.min(900, parseInt(process.env.R2_PRESIGN_EXPIRES_SECONDS || '300', 10) || 300)),
  MEDIA_MAX_PRODUCT_BYTES: (parseInt(process.env.MEDIA_MAX_PRODUCT_MB || '5', 10) || 5) * 1024 * 1024,
  MEDIA_MAX_COMBO_BYTES: (parseInt(process.env.MEDIA_MAX_COMBO_MB || '5', 10) || 5) * 1024 * 1024,
  MEDIA_MAX_CATEGORY_BYTES: (parseInt(process.env.MEDIA_MAX_CATEGORY_MB || '3', 10) || 3) * 1024 * 1024,
  MEDIA_MAX_BANNER_BYTES: (parseInt(process.env.MEDIA_MAX_BANNER_MB || '8', 10) || 8) * 1024 * 1024,
  MEDIA_MAX_BRAND_BYTES: (parseInt(process.env.MEDIA_MAX_BRAND_MB || '3', 10) || 3) * 1024 * 1024,
  MEDIA_MAX_REVIEW_BYTES: (parseInt(process.env.MEDIA_MAX_REVIEW_MB || '5', 10) || 5) * 1024 * 1024
};

export const env = ENV;
