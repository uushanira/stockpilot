import { Router } from 'express';
import { getGoodsReceipt, listGoodsReceipts } from '../controllers/purchase-orders';
import { authenticate } from '../middleware/authenticate';
import { validateQuery } from '../middleware/validate-query';
import { validateUuidParam } from '../middleware/validate-uuid-param';
import { goodsReceiptListQuerySchema } from '../validators/purchase-orders';

const router = Router();
router.use(authenticate);
router.get('/', validateQuery(goodsReceiptListQuerySchema), listGoodsReceipts);
router.get('/:id', validateUuidParam('id'), getGoodsReceipt);
export default router;
