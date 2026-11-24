export interface AdminSettingsDto {
  codFee: number;
  freeDeliveryThreshold: number;
  defaultDeliveryFee: number;
  maxCodOrderValue: number;
  defaultReturnWindowDays: number;
  defaultCourier: string;
}

export interface AuditLogDto {
  id: string;
  adminName: string;
  action: string;
  entity: string;
  entityId: string;
  details: string;
  ip: string;
  timestamp: string;
}
