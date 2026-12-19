import { Router } from 'express';
import { getCompanySettings, patchCompanySettings } from '../controllers/billing-settings';
import { authenticate } from '../middleware/authenticate';
import { authorize } from '../middleware/authorize';
import { validateBody } from '../middleware/validate-body';
import { UserRole } from '../models/user-role';
import { companySettingsPatchSchema } from '../validators/billing';

const router = Router();
router.use(authenticate);
router.get('/', getCompanySettings);
router.patch('/', authorize(UserRole.Admin), validateBody(companySettingsPatchSchema), patchCompanySettings);
export default router;
