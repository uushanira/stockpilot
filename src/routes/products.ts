import { Router } from 'express';
import { createProduct, deleteProduct, getProduct, listProducts, updateProduct } from '../controllers/products';
import { authenticate } from '../middleware/authenticate';
import { authorize } from '../middleware/authorize';
import { validateBody } from '../middleware/validate-body';
import { validateQuery } from '../middleware/validate-query';
import { validateUuidParam } from '../middleware/validate-uuid-param';
import { UserRole } from '../models/user-role';
import { createProductSchema, productListQuerySchema, updateProductSchema } from '../validators/catalog';

const router = Router();

router.use(authenticate);
router.get('/', validateQuery(productListQuerySchema), listProducts);
router.get('/:id', validateUuidParam('id'), getProduct);
router.post('/', authorize(UserRole.Admin, UserRole.Manager), validateBody(createProductSchema), createProduct);
router.patch('/:id', authorize(UserRole.Admin, UserRole.Manager), validateUuidParam('id'), validateBody(updateProductSchema), updateProduct);
router.delete('/:id', authorize(UserRole.Admin), validateUuidParam('id'), deleteProduct);

export default router;
