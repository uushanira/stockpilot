import { Router } from 'express';
import { getSalesShipment, listSalesShipments } from '../controllers/sales-orders';
import { authenticate } from '../middleware/authenticate';
import { validateQuery } from '../middleware/validate-query';
import { validateUuidParam } from '../middleware/validate-uuid-param';
import { salesShipmentListQuerySchema } from '../validators/sales-orders';

const router = Router();
router.use(authenticate);
router.get('/', validateQuery(salesShipmentListQuerySchema), listSalesShipments);
router.get('/:id', validateUuidParam('id'), getSalesShipment);
export default router;
