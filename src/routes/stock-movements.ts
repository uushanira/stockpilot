import { Router } from 'express';
import { getStockMovement, listStockMovements } from '../controllers/inventory';
import { authenticate } from '../middleware/authenticate';
import { validateQuery } from '../middleware/validate-query';
import { validateUuidParam } from '../middleware/validate-uuid-param';
import { stockMovementListQuerySchema } from '../validators/inventory';

const router = Router();

router.use(authenticate);
router.get('/', validateQuery(stockMovementListQuerySchema), listStockMovements);
router.get('/:id', validateUuidParam('id'), getStockMovement);

export default router;
