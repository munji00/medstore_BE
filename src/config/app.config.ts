import { ENV } from './env.js';

export const appConfig = {
  name: 'MedStore E-Commerce API',
  version: '1.0.0',
  port: ENV.PORT,
  apiPrefix: ENV.API_PREFIX,
  isProduction: ENV.NODE_ENV === 'production',
  defaultPageLimit: 8,
  maxPageLimit: 100
};
