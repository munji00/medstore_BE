import { Router } from 'express';
import { SearchController } from './search.controller.js';

const router = Router();
const controller = new SearchController();

router.get('/', controller.search);
router.get('/suggestions', controller.suggestions);

export default router;
