export interface InventoryItem {
  productId: string;
  sku: string;
  name: string;
  stock: number;
  lowStockThreshold: number;
  isLowStock: boolean;
}
