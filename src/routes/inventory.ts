import { Router } from 'express';
import {
  adjustStock,
  createInventory,
  getInventory,
  listInventory,
  listLowStock,
  stockIn,
  stockOut,
  transferStock,
  updateReorderLevel,
} from '../controllers/inventory';
import { authenticate } from '../middleware/authenticate';
import { authorize } from '../middleware/authorize';
import { validateBody } from '../middleware/validate-body';
import { validateQuery } from '../middleware/validate-query';
import { validateUuidParam } from '../middleware/validate-uuid-param';
import { UserRole } from '../models/user-role';
import {
  createInventorySchema,
  inventoryListQuerySchema,
  stockAdjustmentSchema,
  stockChangeSchema,
  stockTransferSchema,
  updateReorderLevelSchema,
} from '../validators/inventory';

const router = Router();
const managers = authorize(UserRole.Admin, UserRole.Manager);

router.use(authenticate);
router.get('/low-stock', validateQuery(inventoryListQuerySchema), listLowStock);
router.get('/', validateQuery(inventoryListQuerySchema), listInventory);
router.post('/', managers, validateBody(createInventorySchema), createInventory);
router.get('/:id', validateUuidParam('id'), getInventory);
router.patch('/:id/reorder-level', managers, validateUuidParam('id'), validateBody(updateReorderLevelSchema), updateReorderLevel);
router.post('/stock-in', managers, validateBody(stockChangeSchema), stockIn);
router.post('/stock-out', managers, validateBody(stockChangeSchema), stockOut);
router.post('/adjustment', managers, validateBody(stockAdjustmentSchema), adjustStock);
router.post('/transfer', managers, validateBody(stockTransferSchema), transferStock);

export default router;
