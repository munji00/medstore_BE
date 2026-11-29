export interface IStorageService {
  uploadFile(fileBuffer: Buffer, fileName: string, mimeType: string, folder?: string): Promise<string>;
  getSignedDownloadUrl(fileKey: string, expiresInSeconds?: number): Promise<string>;
  deleteFile(fileKey: string): Promise<boolean>;
}
