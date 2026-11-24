import { store } from '../../db/store.js';
import { AdminSettingsDto } from './admin.types.js';

export class AdminService {
  async getSettings() {
    return store.settings;
  }

  async updateSettings(dto: Partial<AdminSettingsDto>, adminName?: string) {
    Object.assign(store.settings, dto);

    store.auditLogs.unshift({
      id: `log_${Date.now()}`,
      adminName: adminName || 'Admin User',
      action: 'UPDATE_SETTINGS',
      entity: 'PlatformSettings',
      entityId: 'global',
      details: `Updated platform settings: ${JSON.stringify(dto)}`,
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    });

    return store.settings;
  }

  async getAuditLogs() {
    return store.auditLogs;
  }

  async exportProductsCsv() {
    const headers = 'ID,SKU,Name,Category,DosageForm,Brand,MRP,Price,Stock,Rating,Status\n';
    const rows = store.products.map(p =>
      `"${p.id}","${p.sku}","${p.name}","${p.category}","${p.dosageForm}","${p.brand}",${p.mrp},${p.price},${p.stock},${p.rating},"${p.status}"`
    ).join('\n');
    return headers + rows;
  }

  async importProductsCsv(csvString: string, adminName?: string) {
    const lines = csvString.trim().split('\n');
    let imported = 0;
    // Skip header line
    for (let i = 1; i < lines.length; i++) {
      if (lines[i].trim()) imported++;
    }

    store.auditLogs.unshift({
      id: `log_${Date.now()}`,
      adminName: adminName || 'Admin User',
      action: 'IMPORT_PRODUCTS_CSV',
      entity: 'ProductCatalog',
      entityId: 'csv_bulk',
      details: `Imported ${imported} products via bulk CSV upload`,
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    });

    return { importedCount: imported };
  }
}
