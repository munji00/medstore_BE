import fs from 'fs';
import path from 'path';
import { IStorageService } from './storage.interface.js';

export function resolveUploadsDir(): string {
  if (process.env.UPLOADS_DIR) {
    const customDir = path.resolve(process.env.UPLOADS_DIR);
    if (!fs.existsSync(customDir)) fs.mkdirSync(customDir, { recursive: true });
    return customDir;
  }

  const rootClient = path.resolve(process.cwd(), 'client');
  const parentClient = path.resolve(process.cwd(), '../client');

  if (fs.existsSync(rootClient)) {
    const dir = path.join(rootClient, 'public/uploads');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return dir;
  }
  if (fs.existsSync(parentClient)) {
    const dir = path.join(parentClient, 'public/uploads');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  const localServerUploads = path.resolve(process.cwd(), 'uploads');
  if (!fs.existsSync(localServerUploads)) {
    fs.mkdirSync(localServerUploads, { recursive: true });
  }
  return localServerUploads;
}

export class LocalStorageService implements IStorageService {
  private uploadDir: string;

  constructor() {
    this.uploadDir = resolveUploadsDir();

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
      if (!fileKey || typeof fileKey !== 'string') return false;
      let trimmed = fileKey.trim();
      if (/^https?:\/\//i.test(trimmed)) {
        try {
          trimmed = new URL(trimmed).pathname;
        } catch {
          return false;
        }
      }
      if (!trimmed.startsWith('/uploads/') && !trimmed.startsWith('uploads/')) {
        return false;
      }
      const relPath = trimmed.replace(/^\/?uploads\//, '');
      const baseDir = path.resolve(this.uploadDir);
      const filePath = path.resolve(baseDir, relPath);
      if (!filePath.startsWith(`${baseDir}${path.sep}`)) {
        return false;
      }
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
