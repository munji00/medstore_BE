import fs from 'fs';
import path from 'path';
import { IStorageService } from './storage.interface.js';

export class LocalStorageService implements IStorageService {
  private uploadDir: string;

  constructor() {
    // Resolve client/public/uploads whether running from server/ or root
    const rootUploads = path.resolve(process.cwd(), 'client/public/uploads');
    const parentUploads = path.resolve(process.cwd(), '../client/public/uploads');
    
    if (fs.existsSync(rootUploads)) {
      this.uploadDir = rootUploads;
    } else if (fs.existsSync(parentUploads)) {
      this.uploadDir = parentUploads;
    } else {
      // Create in root or parent
      this.uploadDir = fs.existsSync(path.resolve(process.cwd(), 'client')) ? rootUploads : parentUploads;
      fs.mkdirSync(this.uploadDir, { recursive: true });
    }
  }

  async uploadFile(fileBuffer: Buffer, fileName: string, _mimeType: string): Promise<string> {
    const ext = path.extname(fileName) || '.jpg';
    const cleanBaseName = path.basename(fileName, ext).replace(/[^a-zA-Z0-9_-]/g, '');
    const uniqueFileName = cleanBaseName.startsWith('prod_')
      ? `${cleanBaseName}${ext}`
      : `${Date.now()}-${cleanBaseName || 'product'}${ext}`;
    const destinationPath = path.join(this.uploadDir, uniqueFileName);

    await fs.promises.writeFile(destinationPath, fileBuffer);
    
    // Return web-accessible client public path for Postgres storage
    return `/uploads/${uniqueFileName}`;
  }

  async getSignedDownloadUrl(fileKey: string): Promise<string> {
    return fileKey.startsWith('/') ? fileKey : `/${fileKey}`;
  }

  async deleteFile(fileKey: string): Promise<boolean> {
    try {
      const fileName = path.basename(fileKey);
      const filePath = path.join(this.uploadDir, fileName);
      if (fs.existsSync(filePath)) {
        await fs.promises.unlink(filePath);
      }
      return true;
    } catch {
      return false;
    }
  }
}
