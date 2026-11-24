import { Router } from 'express';
import { WishlistController } from './wishlist.controller.js';

const router = Router();
const controller = new WishlistController();

router.get('/', controller.get);
router.post('/toggle', controller.toggle);

export default router;
