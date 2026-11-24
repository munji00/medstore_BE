import { Router } from 'express';
import { CategoryController } from './category.controller.js';

const router = Router();
const controller = new CategoryController();

router.get('/', controller.getAll);

export default router;
