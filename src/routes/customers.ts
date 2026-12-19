import { Router } from 'express';
import { createCustomer, deactivateCustomer, getCustomer, listCustomers, updateCustomer } from '../controllers/customers';
import { authenticate } from '../middleware/authenticate';
import { authorize } from '../middleware/authorize';
import { validateBody } from '../middleware/validate-body';
import { validateBusinessPartnerUpdate } from '../middleware/validate-business-partner-update';
import { validateQuery } from '../middleware/validate-query';
import { validateUuidParam } from '../middleware/validate-uuid-param';
import { UserRole } from '../models/user-role';
import { adminUpdateCustomerSchema, createCustomerSchema, customerListQuerySchema, managerUpdateCustomerSchema } from '../validators/business-partner';

const router = Router();
router.use(authenticate);
router.get('/', validateQuery(customerListQuerySchema), listCustomers);
router.get('/:id', validateUuidParam('id'), getCustomer);
router.post('/', authorize(UserRole.Admin, UserRole.Manager), validateBody(createCustomerSchema), createCustomer);
router.patch('/:id', authorize(UserRole.Admin, UserRole.Manager), validateUuidParam('id'), validateBusinessPartnerUpdate(adminUpdateCustomerSchema, managerUpdateCustomerSchema), updateCustomer);
router.delete('/:id', authorize(UserRole.Admin), validateUuidParam('id'), deactivateCustomer);
export default router;
