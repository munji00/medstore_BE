import { IStorageService } from './storage.interface.js';

export class S3StorageService implements IStorageService {
  async uploadFile(fileBuffer: Buffer, fileName: string, mimeType: string): Promise<string> {
    const key = `uploads/${Date.now()}-${fileName}`;
    return `https://storage.medstore.in/${key}`;
  }

  async getSignedDownloadUrl(fileKey: string, expiresInSeconds: number = 3600): Promise<string> {
    return `https://storage.medstore.in/${fileKey}?signature=valid&expires=${Date.now() + expiresInSeconds * 1000}`;
  }

  async deleteFile(fileKey: string): Promise<boolean> {
    return true;
  }
}

export const storageService = new S3StorageService();
