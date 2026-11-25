import { IStorageService } from './storage.interface.js';
import { LocalStorageService } from './local.storage.js';
import { S3StorageService } from './s3.storage.js';

export * from './storage.interface.js';
export * from './local.storage.js';
export * from './s3.storage.js';

export function createStorageService(): IStorageService {
  const provider = (process.env.STORAGE_PROVIDER || 'local').toLowerCase();

  if (provider === 's3' && process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) {
    return new S3StorageService();
  }

  // Default: local client public folder storage with paths saved in Postgres
  return new LocalStorageService();
}

export const storageService = createStorageService();
