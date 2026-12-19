import { Router } from 'express';
import {
  cancelSalesOrder, confirmSalesOrder, createSalesOrder, fulfillSalesOrder,
  getSalesOrder, listSalesOrderShipments, listSalesOrders, updateSalesOrder,
} from '../controllers/sales-orders';
import { authenticate } from '../middleware/authenticate';
import { authorize } from '../middleware/authorize';
import { validateBody } from '../middleware/validate-body';
import { validateIdempotencyKey } from '../middleware/validate-idempotency-key';
import { validateQuery } from '../middleware/validate-query';
import { validateUuidParam } from '../middleware/validate-uuid-param';
import { UserRole } from '../models/user-role';
import { createSalesOrderSchema, createSalesShipmentSchema, salesOrderListQuerySchema, salesShipmentListQuerySchema, updateSalesOrderSchema } from '../validators/sales-orders';

const router = Router();
const writers = authorize(UserRole.Admin, UserRole.Manager);
router.use(authenticate);
router.get('/', validateQuery(salesOrderListQuerySchema), listSalesOrders);
router.post('/', writers, validateBody(createSalesOrderSchema), createSalesOrder);
router.get('/:id/shipments', validateUuidParam('id'), validateQuery(salesShipmentListQuerySchema), listSalesOrderShipments);
router.post('/:id/confirm', writers, validateUuidParam('id'), confirmSalesOrder);
router.post('/:id/cancel', writers, validateUuidParam('id'), cancelSalesOrder);
router.post('/:id/fulfill', writers, validateUuidParam('id'), validateIdempotencyKey, validateBody(createSalesShipmentSchema), fulfillSalesOrder);
router.get('/:id', validateUuidParam('id'), getSalesOrder);
router.patch('/:id', writers, validateUuidParam('id'), validateBody(updateSalesOrderSchema), updateSalesOrder);
export default router;
