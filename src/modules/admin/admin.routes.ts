import { Router } from 'express';
import { AdminController } from './admin.controller.js';

const router = Router();
const controller = new AdminController();

router.post('/login', controller.login);
router.get('/settings', controller.getSettings);
router.patch('/settings', controller.updateSettings);
router.get('/audit-logs', controller.getAuditLogs);
router.get('/products/export-csv', controller.exportCsv);
router.post('/products/import-csv', controller.importCsv);

export default router;
