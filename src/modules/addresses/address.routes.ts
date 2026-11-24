import { Router } from 'express';
import { AddressController } from './address.controller.js';
import { validate } from '../../common/middleware/validation.middleware.js';
import { createAddressSchema, updateAddressSchema } from './address.validation.js';

const router = Router();
const controller = new AddressController();

router.get('/', controller.getAll);
router.post('/', validate(createAddressSchema), controller.create);
router.patch('/:id', validate(updateAddressSchema), controller.update);
router.delete('/:id', controller.delete);

export default router;
