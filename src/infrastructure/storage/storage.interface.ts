export interface StorageHeadResult {
  exists: boolean;
  contentType?: string;
  contentLength?: number;
  etag?: string;
  cacheControl?: string;
  metadata?: Record<string, string>;
}

export interface PresignedUploadRequest {
  objectKey: string;
  contentType: string;
  contentLength?: number;
  expiresInSeconds?: number;
  cacheControl?: string;
}

export interface PresignedUploadResponse {
  uploadUrl: string;
  objectKey: string;
  publicUrl: string;
  expiresInSeconds: number;
  expiresAt: string;
  requiredHeaders: Record<string, string>;
}

export interface IStorageService {
  uploadFile(fileBuffer: Buffer, fileName: string, mimeType: string, folder?: string): Promise<string>;
  getSignedDownloadUrl(fileKey: string, expiresInSeconds?: number): Promise<string>;
  deleteFile(fileKey: string): Promise<boolean>;
  headObject?(objectKey: string): Promise<StorageHeadResult>;
  exists?(objectKey: string): Promise<boolean>;
}
