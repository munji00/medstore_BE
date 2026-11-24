import { store } from '../../db/store.js';

export class InventoryService {
  async getInventorySummary() {
    const items = store.products.map(p => ({
      productId: p.id,
      sku: p.sku,
      name: p.name,
      stock: p.stock,
      lowStockThreshold: 10,
      isLowStock: p.stock <= 10
    }));

    const totalStock = items.reduce((sum, item) => sum + item.stock, 0);
    const lowStockCount = items.filter(item => item.isLowStock).length;
    const outOfStockCount = items.filter(item => item.stock === 0).length;

    return {
      totalStock,
      lowStockCount,
      outOfStockCount,
      items
    };
  }

  async checkStock(productId: string, quantity: number): Promise<boolean> {
    const product = store.products.find(p => p.id === productId);
    if (!product) return false;
    return product.stock >= quantity;
  }
}
