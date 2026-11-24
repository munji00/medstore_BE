import { ENV } from './env.js';

export const loggerConfig = {
  level: ENV.NODE_ENV === 'production' ? 'info' : 'debug',
  enableConsole: true,
  logToFile: false,
  timestampFormat: 'YYYY-MM-DD HH:mm:ss'
};
