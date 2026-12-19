import { Router } from 'express';
import { ComboController } from './combo.controller.js';

export const comboRoutes = Router();
const controller = new ComboController();

// Public routes for fetching combos
comboRoutes.get('/', controller.getAll);
comboRoutes.get('/:id', controller.getById);

// Admin routes (also mounted under /api/v1/admin/combos)
comboRoutes.post('/', controller.create);
comboRoutes.put('/:id', controller.update);
comboRoutes.delete('/:id', controller.delete);
