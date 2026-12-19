import { Router } from 'express';
import { login, register } from '../controllers/auth';
import { validateBody } from '../middleware/validate-body';
import { loginSchema, registerSchema } from '../validators/auth';

const router = Router();

router.post('/register', validateBody(registerSchema), register);
router.post('/login', validateBody(loginSchema), login);

export default router;
