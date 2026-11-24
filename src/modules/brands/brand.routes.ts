import { Router } from 'express';
import { BrandController } from './brand.controller.js';

const router = Router();
const controller = new BrandController();

router.get('/', controller.getAll);

export default router;
