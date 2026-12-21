import { Router } from 'express';

import { requireAuth } from '../../middleware/require-auth.js';
import * as environmentsController from './environments.controller.js';

export const environmentsRouter = Router();

environmentsRouter.get(
    '/environments/:envId/config',
    requireAuth,
    environmentsController.getConfig,
);
