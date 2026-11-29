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

    // Pre-create category subdirectories
    const subfolders = ['products', 'banners', 'combos', 'categories'];
    for (const sub of subfolders) {
      const subPath = path.join(this.uploadDir, sub);
      if (!fs.existsSync(subPath)) {
        fs.mkdirSync(subPath, { recursive: true });
      }
    }
  }

  async uploadFile(fileBuffer: Buffer, fileName: string, _mimeType: string, folder: string = 'products'): Promise<string> {
    const ext = path.extname(fileName) || '.jpg';
    const cleanBaseName = path.basename(fileName, ext).replace(/[^a-zA-Z0-9_-]/g, '');
    const cleanFolder = (folder || 'products').toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'products';

    const targetDir = path.join(this.uploadDir, cleanFolder);
    if (!fs.existsSync(targetDir)) {
      await fs.promises.mkdir(targetDir, { recursive: true });
    }

    const uniqueFileName = cleanBaseName.startsWith('prod_') || cleanBaseName.startsWith('banner_') || cleanBaseName.startsWith('combo_') || cleanBaseName.startsWith('cat_')
      ? `${cleanBaseName}${ext}`
      : `${Date.now()}-${cleanBaseName || 'image'}${ext}`;
    
    const destinationPath = path.join(targetDir, uniqueFileName);

    await fs.promises.writeFile(destinationPath, fileBuffer);
    
    // Return web-accessible client public path for Postgres storage
    return `/uploads/${cleanFolder}/${uniqueFileName}`;
  }

  async getSignedDownloadUrl(fileKey: string): Promise<string> {
    return fileKey.startsWith('/') ? fileKey : `/${fileKey}`;
  }

  async deleteFile(fileKey: string): Promise<boolean> {
    try {
      // Handle paths like /uploads/products/file.jpg or products/file.jpg or file.jpg
      let relPath = fileKey.replace(/^\/?(uploads\/)?/, '');
      const filePath = path.join(this.uploadDir, relPath);
      if (fs.existsSync(filePath)) {
        await fs.promises.unlink(filePath);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }
}
