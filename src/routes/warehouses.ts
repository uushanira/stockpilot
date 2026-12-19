import { Router } from 'express';
import { createWarehouse, deleteWarehouse, getWarehouse, listWarehouses, updateWarehouse } from '../controllers/warehouses';
import { authenticate } from '../middleware/authenticate';
import { authorize } from '../middleware/authorize';
import { validateBody } from '../middleware/validate-body';
import { validateQuery } from '../middleware/validate-query';
import { validateUuidParam } from '../middleware/validate-uuid-param';
import { UserRole } from '../models/user-role';
import { createWarehouseSchema, updateWarehouseSchema, warehouseListQuerySchema } from '../validators/warehouse';

const router = Router();

router.use(authenticate);
router.get('/', validateQuery(warehouseListQuerySchema), listWarehouses);
router.get('/:id', validateUuidParam('id'), getWarehouse);
router.post('/', authorize(UserRole.Admin, UserRole.Manager), validateBody(createWarehouseSchema), createWarehouse);
router.patch('/:id', authorize(UserRole.Admin, UserRole.Manager), validateUuidParam('id'), validateBody(updateWarehouseSchema), updateWarehouse);
router.delete('/:id', authorize(UserRole.Admin), validateUuidParam('id'), deleteWarehouse);

export default router;
