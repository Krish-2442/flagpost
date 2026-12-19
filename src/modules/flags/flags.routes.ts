import { Router } from 'express';

import { requireAuth } from '../../middleware/require-auth.js';
import { requireRole } from '../../middleware/require-role.js';
import * as flagsController from './flags.controller.js';

export const flagsRouter = Router();

const configPath = '/flags/:flagKey/envs/:envId';

flagsRouter.get('/flags', requireAuth, flagsController.listFlags);
flagsRouter.post('/flags', requireAuth, requireRole('EDITOR'), flagsController.createFlag);
flagsRouter.get(configPath, requireAuth, flagsController.getConfig);
flagsRouter.put(configPath, requireAuth, requireRole('EDITOR'), flagsController.updateConfig);
flagsRouter.post(
    `${configPath}/kill`,
    requireAuth,
    requireRole('EDITOR'),
    flagsController.killConfig,
);
flagsRouter.post(
    `${configPath}/rollback`,
    requireAuth,
    requireRole('EDITOR'),
    flagsController.rollbackConfig,
);
flagsRouter.get(`${configPath}/audit`, requireAuth, flagsController.listAudit);
