import { Router } from 'express';
import { getProfile, listUsers } from '../controllers/users';
import { authenticate } from '../middleware/authenticate';
import { authorize } from '../middleware/authorize';
import { UserRole } from '../models/user';

const router = Router();

router.get('/me', authenticate, getProfile);
router.get('/', authenticate, authorize(UserRole.Admin, UserRole.Manager), listUsers);

export default router;
