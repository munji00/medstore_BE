import { ENV } from '../../config/env.js';
import { IStorageService } from './storage.interface.js';
import { LocalStorageService } from './local.storage.js';
import { R2StorageService } from './r2.storage.js';
import { S3StorageService } from './s3.storage.js';

export * from './storage.interface.js';
export * from './local.storage.js';
export * from './r2.storage.js';
export * from './s3.storage.js';
export * from './media-url.js';

export const r2StorageService = new R2StorageService();

export function createStorageService(): IStorageService {
  const provider = ENV.STORAGE_PROVIDER;

  if (provider === 'r2' || (provider !== 'local' && r2StorageService.isConfigured())) {
    return r2StorageService;
  }

  if (provider === 's3' && process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) {
    return new S3StorageService();
  }

  return new LocalStorageService();
}

export const storageService: IStorageService = createStorageService();
