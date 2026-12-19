import { Router } from 'express';
import {
  approvePurchaseOrder,
  cancelPurchaseOrder,
  createPurchaseOrder,
  getPurchaseOrder,
  listPurchaseOrderReceipts,
  listPurchaseOrders,
  receivePurchaseOrder,
  updatePurchaseOrder,
} from '../controllers/purchase-orders';
import { authenticate } from '../middleware/authenticate';
import { authorize } from '../middleware/authorize';
import { validateBody } from '../middleware/validate-body';
import { validateIdempotencyKey } from '../middleware/validate-idempotency-key';
import { validateQuery } from '../middleware/validate-query';
import { validateUuidParam } from '../middleware/validate-uuid-param';
import { UserRole } from '../models/user-role';
import {
  createGoodsReceiptSchema,
  createPurchaseOrderSchema,
  goodsReceiptListQuerySchema,
  purchaseOrderListQuerySchema,
  updatePurchaseOrderSchema,
} from '../validators/purchase-orders';

const router = Router();
const buyers = authorize(UserRole.Admin, UserRole.Manager);

router.use(authenticate);
router.get('/', validateQuery(purchaseOrderListQuerySchema), listPurchaseOrders);
router.post('/', buyers, validateBody(createPurchaseOrderSchema), createPurchaseOrder);
router.get('/:id/receipts', validateUuidParam('id'), validateQuery(goodsReceiptListQuerySchema), listPurchaseOrderReceipts);
router.post('/:id/approve', buyers, validateUuidParam('id'), approvePurchaseOrder);
router.post('/:id/cancel', buyers, validateUuidParam('id'), cancelPurchaseOrder);
router.post('/:id/receive', buyers, validateUuidParam('id'), validateIdempotencyKey, validateBody(createGoodsReceiptSchema), receivePurchaseOrder);
router.get('/:id', validateUuidParam('id'), getPurchaseOrder);
router.patch('/:id', buyers, validateUuidParam('id'), validateBody(updatePurchaseOrderSchema), updatePurchaseOrder);

export default router;
