import { Router } from 'express';
import { ProductController } from './product.controller.js';
import { validate } from '../../common/middleware/validation.middleware.js';
import { createProductSchema, updateProductRatingSchema } from './product.validation.js';

const router = Router();
const controller = new ProductController();

router.get('/', controller.getAll);
router.get('/:idOrSlug', controller.getOne);
router.post('/', validate(createProductSchema), controller.create);
router.post('/:id/rating', validate(updateProductRatingSchema), controller.updateRating);

export default router;
