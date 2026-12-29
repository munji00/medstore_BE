export type MediaResourceTypeValue = 'PRODUCT' | 'COMBO' | 'CATEGORY' | 'BANNER' | 'BRAND' | 'REVIEW';
export type MediaUploadStatusValue = 'PENDING' | 'VERIFIED' | 'FAILED' | 'DELETED';

export const RESOURCE_TYPE_TO_FOLDER: Record<MediaResourceTypeValue, string> = {
  PRODUCT: 'products',
  COMBO: 'combos',
  CATEGORY: 'categories',
  BANNER: 'banners',
  BRAND: 'brands',
  REVIEW: 'reviews'
};

export interface PresignFileInput {
  variant?: string;
  mimeType: string;
  fileSize: number;
  width?: number;
  height?: number;
  altText?: string;
  sortOrder?: number;
  isPrimary?: boolean;
}

export interface PresignMediaRequest {
  resourceType: MediaResourceTypeValue;
  resourceId: string;
  groupId?: string;
  isDraft?: boolean;
  files: PresignFileInput[];
}

export interface VerifyMediaRequest {
  assetIds: string[];
}

export interface RegisterMediaGroupInput {
  groupId?: string;
  assetIds: string[];
  altText?: string;
  sortOrder?: number;
  isPrimary?: boolean;
  replaceObjectKey?: string;
}

export interface RegisterMediaRequest {
  resourceType: MediaResourceTypeValue;
  resourceId: string;
  groups: RegisterMediaGroupInput[];
}

export interface MediaAssetDto {
  id: string;
  groupId: string | null;
  resourceType: MediaResourceTypeValue;
  resourceId: string;
  objectKey: string;
  publicUrl: string;
  format: string;
  mimeType: string;
  fileSize: number;
  width: number | null;
  height: number | null;
  variant: string;
  altText: string | null;
  sortOrder: number;
  isPrimary: boolean;
  status: MediaUploadStatusValue;
  verifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
