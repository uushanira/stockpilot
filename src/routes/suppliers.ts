import { Router } from 'express';
import { createSupplier, deactivateSupplier, getSupplier, listSuppliers, updateSupplier } from '../controllers/suppliers';
import { authenticate } from '../middleware/authenticate';
import { authorize } from '../middleware/authorize';
import { validateBody } from '../middleware/validate-body';
import { validateBusinessPartnerUpdate } from '../middleware/validate-business-partner-update';
import { validateQuery } from '../middleware/validate-query';
import { validateUuidParam } from '../middleware/validate-uuid-param';
import { UserRole } from '../models/user-role';
import { adminUpdateSupplierSchema, createSupplierSchema, managerUpdateSupplierSchema, supplierListQuerySchema } from '../validators/business-partner';

const router = Router();
router.use(authenticate);
router.get('/', validateQuery(supplierListQuerySchema), listSuppliers);
router.get('/:id', validateUuidParam('id'), getSupplier);
router.post('/', authorize(UserRole.Admin, UserRole.Manager), validateBody(createSupplierSchema), createSupplier);
router.patch('/:id', authorize(UserRole.Admin, UserRole.Manager), validateUuidParam('id'), validateBusinessPartnerUpdate(adminUpdateSupplierSchema, managerUpdateSupplierSchema), updateSupplier);
router.delete('/:id', authorize(UserRole.Admin), validateUuidParam('id'), deactivateSupplier);
export default router;
