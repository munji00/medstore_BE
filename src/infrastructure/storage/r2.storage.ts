import crypto from 'node:crypto';
import path from 'node:path';
import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  GetObjectCommand
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { ENV } from '../../config/env.js';
import { AppError } from '../../common/errors/app.error.js';
import { ErrorCodes } from '../../common/errors/error.codes.js';
import { logger } from '../../observability/logger.js';
import {
  IStorageService,
  PresignedUploadRequest,
  PresignedUploadResponse,
  StorageHeadResult
} from './storage.interface.js';
import { extractR2ObjectKey, resolvePublicMediaUrl } from './media-url.js';

export interface R2StorageConfig {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  endpoint: string;
  publicBaseUrl: string;
  presignExpiresSeconds: number;
}

export interface R2ConfigValidation {
  valid: boolean;
  missing: string[];
  warnings: string[];
}

export const DEFAULT_IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable';

export function loadR2ConfigFromEnv(): R2StorageConfig {
  const accountId = ENV.R2_ACCOUNT_ID;
  const endpoint =
    ENV.R2_ENDPOINT || (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '');

  return {
    accountId,
    accessKeyId: ENV.R2_ACCESS_KEY_ID,
    secretAccessKey: ENV.R2_SECRET_ACCESS_KEY,
    bucketName: ENV.R2_BUCKET_NAME,
    endpoint,
    publicBaseUrl: ENV.R2_PUBLIC_BASE_URL,
    presignExpiresSeconds: ENV.R2_PRESIGN_EXPIRES_SECONDS
  };
}

export function validateR2Config(config: R2StorageConfig): R2ConfigValidation {
  const missing: string[] = [];
  const warnings: string[] = [];

  if (!config.accountId) missing.push('R2_ACCOUNT_ID');
  if (!config.accessKeyId) missing.push('R2_ACCESS_KEY_ID');
  if (!config.secretAccessKey) missing.push('R2_SECRET_ACCESS_KEY');
  if (!config.bucketName) missing.push('R2_BUCKET_NAME');
  if (!config.endpoint) missing.push('R2_ENDPOINT');
  if (!config.publicBaseUrl) {
    missing.push('R2_PUBLIC_BASE_URL');
  } else {
    try {
      const parsed = new URL(config.publicBaseUrl);
      if (!['https:', 'http:'].includes(parsed.protocol)) {
        warnings.push('R2_PUBLIC_BASE_URL should use https://');
      }
    } catch {
      missing.push('R2_PUBLIC_BASE_URL');
    }
  }

  return {
    valid: missing.length === 0,
    missing,
    warnings
  };
}

export class R2StorageService implements IStorageService {
  private readonly config: R2StorageConfig;
  private readonly validation: R2ConfigValidation;
  private readonly client: S3Client | null;

  constructor(configOverride?: Partial<R2StorageConfig>, clientOverride?: S3Client) {
    const base = loadR2ConfigFromEnv();
    this.config = {
      ...base,
      ...configOverride,
      publicBaseUrl: (configOverride?.publicBaseUrl ?? base.publicBaseUrl).trim().replace(/\/+$/, ''),
      endpoint: (configOverride?.endpoint ?? base.endpoint).trim().replace(/\/+$/, '')
    };

    this.validation = validateR2Config(this.config);

    if (clientOverride) {
      this.client = clientOverride;
    } else if (this.config.endpoint && this.config.accessKeyId && this.config.secretAccessKey) {
      this.client = new S3Client({
        region: 'auto',
        endpoint: this.config.endpoint,
        credentials: {
          accessKeyId: this.config.accessKeyId,
          secretAccessKey: this.config.secretAccessKey
        },
        forcePathStyle: false,
        requestChecksumCalculation: 'WHEN_REQUIRED',
        responseChecksumValidation: 'WHEN_REQUIRED'
      });
    } else {
      this.client = null;
    }

    if (!this.validation.valid) {
      logger.warn(
        `[R2Storage] Incomplete R2 configuration (missing: ${this.validation.missing.join(', ')}). R2 operations will fail until configured.`
      );
    } else {
      logger.info(
        `[R2Storage] Initialized for bucket "${this.config.bucketName}" (endpoint: ${this.config.endpoint}, publicBase: ${this.config.publicBaseUrl})`
      );
    }
  }

  public isConfigured(): boolean {
    return this.validation.valid && this.client !== null;
  }

  public getValidationStatus(): R2ConfigValidation {
    return { ...this.validation };
  }

  public getPublicUrl(objectKey: string): string {
    return resolvePublicMediaUrl(objectKey, this.config.publicBaseUrl);
  }

  private assertReady(): S3Client {
    if (!this.validation.valid || !this.client) {
      throw new AppError(
        503,
        ErrorCodes.EXTERNAL_SERVICE_ERROR,
        `Cloudflare R2 storage is not properly configured. Missing: ${this.validation.missing.join(', ')}`
      );
    }
    return this.client;
  }

  private normalizeSafeKey(keyOrUrl: string): string {
    const extracted = extractR2ObjectKey(keyOrUrl) || keyOrUrl.trim().replace(/^\/+/, '');
    if (!extracted || extracted.includes('..') || extracted.includes('\\') || extracted.startsWith('/')) {
      throw new AppError(400, ErrorCodes.INVALID_INPUT, 'Invalid R2 object key');
    }
    return extracted;
  }

  public async uploadBuffer(
    objectKey: string,
    fileBuffer: Buffer,
    mimeType: string,
    cacheControl: string = DEFAULT_IMMUTABLE_CACHE_CONTROL,
    metadata?: Record<string, string>
  ): Promise<string> {
    const client = this.assertReady();
    const safeKey = this.normalizeSafeKey(objectKey);

    try {
      await client.send(
        new PutObjectCommand({
          Bucket: this.config.bucketName,
          Key: safeKey,
          Body: fileBuffer,
          ContentType: mimeType,
          CacheControl: cacheControl,
          ...(metadata ? { Metadata: metadata } : {})
        })
      );
      return safeKey;
    } catch (err: any) {
      logger.error(`[R2Storage] Upload failed for key "${safeKey}": ${err?.message || 'Unknown error'}`);
      throw new AppError(502, ErrorCodes.EXTERNAL_SERVICE_ERROR, 'Failed to upload asset to Cloudflare R2');
    }
  }

  public async uploadFile(
    fileBuffer: Buffer,
    fileName: string,
    mimeType: string,
    folder: string = 'products'
  ): Promise<string> {
    const cleanFolder = (folder || 'products').toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'products';
    const ext = path.extname(fileName).toLowerCase() || (mimeType === 'image/webp' ? '.webp' : '.jpg');
    const objectKey = `${cleanFolder}/legacy/${crypto.randomUUID()}${ext}`;
    return this.uploadBuffer(objectKey, fileBuffer, mimeType);
  }

  public async generatePresignedPutUrl(params: PresignedUploadRequest): Promise<PresignedUploadResponse> {
    const client = this.assertReady();
    const safeKey = this.normalizeSafeKey(params.objectKey);
    const expiresInSeconds = Math.max(
      60,
      Math.min(900, params.expiresInSeconds ?? this.config.presignExpiresSeconds)
    );
    const cacheControl = params.cacheControl || DEFAULT_IMMUTABLE_CACHE_CONTROL;

    try {
      const command = new PutObjectCommand({
        Bucket: this.config.bucketName,
        Key: safeKey,
        ContentType: params.contentType,
        CacheControl: cacheControl
      });

      const uploadUrl = await getSignedUrl(client, command, { expiresIn: expiresInSeconds });
      const expiresAt = new Date(Date.now() + expiresInSeconds * 1000).toISOString();

      return {
        uploadUrl,
        objectKey: safeKey,
        publicUrl: this.getPublicUrl(safeKey),
        expiresInSeconds,
        expiresAt,
        requiredHeaders: {
          'Content-Type': params.contentType,
          'Cache-Control': cacheControl
        }
      };
    } catch (err: any) {
      logger.error(`[R2Storage] Presign failed for key "${safeKey}": ${err?.message || 'Unknown error'}`);
      throw new AppError(502, ErrorCodes.EXTERNAL_SERVICE_ERROR, 'Failed to generate upload authorization URL');
    }
  }

  public async headObject(objectKey: string): Promise<StorageHeadResult> {
    const client = this.assertReady();
    const safeKey = this.normalizeSafeKey(objectKey);

    try {
      const res = await client.send(
        new HeadObjectCommand({
          Bucket: this.config.bucketName,
          Key: safeKey
        })
      );

      return {
        exists: true,
        contentType: res.ContentType,
        contentLength: res.ContentLength,
        etag: res.ETag,
        cacheControl: res.CacheControl,
        metadata: res.Metadata
      };
    } catch (err: any) {
      const status = err?.$metadata?.httpStatusCode;
      if (err?.name === 'NotFound' || err?.Code === 'NotFound' || status === 404) {
        return { exists: false };
      }
      logger.error(`[R2Storage] HeadObject failed for key "${safeKey}": ${err?.message || 'Unknown error'}`);
      throw new AppError(502, ErrorCodes.EXTERNAL_SERVICE_ERROR, 'Failed to inspect asset in Cloudflare R2');
    }
  }

  public async exists(objectKey: string): Promise<boolean> {
    const head = await this.headObject(objectKey);
    return head.exists;
  }

  public async getObjectBytes(objectKey: string, maxBytes?: number): Promise<Buffer | null> {
    const client = this.assertReady();
    const safeKey = this.normalizeSafeKey(objectKey);

    try {
      const res = await client.send(
        new GetObjectCommand({
          Bucket: this.config.bucketName,
          Key: safeKey,
          ...(maxBytes && maxBytes > 0 ? { Range: `bytes=0-${maxBytes - 1}` } : {})
        })
      );

      if (!res.Body) return null;
      const bytes = await res.Body.transformToByteArray();
      return Buffer.from(bytes);
    } catch (err: any) {
      const status = err?.$metadata?.httpStatusCode;
      if (err?.name === 'NoSuchKey' || err?.name === 'NotFound' || status === 404) {
        return null;
      }
      logger.error(`[R2Storage] GetObject failed for key "${safeKey}": ${err?.message || 'Unknown error'}`);
      throw new AppError(502, ErrorCodes.EXTERNAL_SERVICE_ERROR, 'Failed to read asset from Cloudflare R2');
    }
  }

  /**
   * Fetches only the leading bytes + authoritative total Content-Length in a single R2 request.
   */
  public async getObjectPrefixWithMeta(
    objectKey: string,
    maxPrefixBytes: number = 65536
  ): Promise<{ exists: boolean; contentLength: number; contentType?: string; prefixBuffer?: Buffer }> {
    const client = this.assertReady();
    const safeKey = this.normalizeSafeKey(objectKey);

    try {
      const res = await client.send(
        new GetObjectCommand({
          Bucket: this.config.bucketName,
          Key: safeKey,
          Range: `bytes=0-${Math.max(512, maxPrefixBytes) - 1}`
        })
      );

      if (!res.Body) {
        return { exists: false, contentLength: 0 };
      }

      const bytes = Buffer.from(await res.Body.transformToByteArray());
      let totalLength = res.ContentLength ?? bytes.length;
      if (res.ContentRange) {
        const match = res.ContentRange.match(/\/(\d+)$/);
        if (match) {
          totalLength = parseInt(match[1], 10);
        }
      }

      return {
        exists: true,
        contentLength: totalLength,
        contentType: res.ContentType,
        prefixBuffer: bytes
      };
    } catch (err: any) {
      const status = err?.$metadata?.httpStatusCode;
      if (err?.name === 'NoSuchKey' || err?.name === 'NotFound' || status === 404) {
        return { exists: false, contentLength: 0 };
      }
      if (status === 416) {
        // Range Not Satisfiable (e.g. 0-byte file)
        return { exists: true, contentLength: 0, prefixBuffer: Buffer.alloc(0) };
      }
      logger.error(`[R2Storage] Range GetObject failed for key "${safeKey}": ${err?.message || 'Unknown error'}`);
      throw new AppError(502, ErrorCodes.EXTERNAL_SERVICE_ERROR, 'Failed to inspect uploaded asset in Cloudflare R2');
    }
  }

  public async getSignedDownloadUrl(fileKey: string, _expiresInSeconds: number = 3600): Promise<string> {
    return this.getPublicUrl(fileKey);
  }

  public async deleteFile(fileKey: string): Promise<boolean> {
    const extracted = extractR2ObjectKey(fileKey);
    if (!extracted) {
      return false;
    }

    const client = this.assertReady();
    try {
      await client.send(
        new DeleteObjectCommand({
          Bucket: this.config.bucketName,
          Key: extracted
        })
      );
      return true;
    } catch (err: any) {
      logger.error(`[R2Storage] Delete failed for key "${extracted}": ${err?.message || 'Unknown error'}`);
      return false;
    }
  }
}
