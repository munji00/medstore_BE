import { Router } from 'express';
import { InventoryController } from './inventory.controller.js';

const router = Router();
const controller = new InventoryController();

router.get('/summary', controller.getSummary);

export default router;
