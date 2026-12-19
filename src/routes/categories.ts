import { Router } from 'express';
import { createCategory, deleteCategory, getCategory, listCategories, updateCategory } from '../controllers/categories';
import { authenticate } from '../middleware/authenticate';
import { authorize } from '../middleware/authorize';
import { validateBody } from '../middleware/validate-body';
import { validateUuidParam } from '../middleware/validate-uuid-param';
import { UserRole } from '../models/user-role';
import { createCategorySchema, updateCategorySchema } from '../validators/catalog';

const router = Router();

router.use(authenticate);
router.get('/', listCategories);
router.get('/:id', validateUuidParam('id'), getCategory);
router.post('/', authorize(UserRole.Admin, UserRole.Manager), validateBody(createCategorySchema), createCategory);
router.patch('/:id', authorize(UserRole.Admin, UserRole.Manager), validateUuidParam('id'), validateBody(updateCategorySchema), updateCategory);
router.delete('/:id', authorize(UserRole.Admin), validateUuidParam('id'), deleteCategory);

export default router;
