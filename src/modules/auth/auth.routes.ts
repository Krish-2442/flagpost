import { Router } from 'express';

import { loginLimiter, registerLimiter } from '../../middleware/rate-limits.js';
import { requireAuth } from '../../middleware/require-auth.js';
import { requireRole } from '../../middleware/require-role.js';
import * as authController from './auth.controller.js';

export const authRouter = Router();

authRouter.post('/auth/register', registerLimiter, authController.register);
authRouter.post('/auth/login', loginLimiter, authController.login);
authRouter.get('/auth/me', requireAuth, authController.me);
authRouter.post('/members', requireAuth, requireRole('ADMIN'), authController.createMember);
