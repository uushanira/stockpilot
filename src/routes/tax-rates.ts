import { Router } from 'express';
import { createTaxRate, deactivateTaxRate, getTaxRate, listTaxRates, updateTaxRate } from '../controllers/billing-settings';
import { authenticate } from '../middleware/authenticate';
import { authorize } from '../middleware/authorize';
import { validateBody } from '../middleware/validate-body';
import { validateQuery } from '../middleware/validate-query';
import { validateUuidParam } from '../middleware/validate-uuid-param';
import { UserRole } from '../models/user-role';
import { taxRateCreateSchema, taxRateListQuerySchema, taxRatePatchSchema } from '../validators/billing';

const router = Router();
router.use(authenticate);
router.get('/', validateQuery(taxRateListQuerySchema), listTaxRates);
router.get('/:id', validateUuidParam('id'), getTaxRate);
router.post('/', authorize(UserRole.Admin), validateBody(taxRateCreateSchema), createTaxRate);
router.patch('/:id', authorize(UserRole.Admin), validateUuidParam('id'), validateBody(taxRatePatchSchema), updateTaxRate);
router.delete('/:id', authorize(UserRole.Admin), validateUuidParam('id'), deactivateTaxRate);
export default router;
