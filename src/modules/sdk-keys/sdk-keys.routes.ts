import { Router } from 'express';

import { requireAuth } from '../../middleware/require-auth.js';
import { requireRole } from '../../middleware/require-role.js';
import * as sdkKeysController from './sdk-keys.controller.js';

export const sdkKeysRouter = Router();

const envKeysPath = '/environments/:envId/sdk-keys';

sdkKeysRouter.get(envKeysPath, requireAuth, requireRole('ADMIN'), sdkKeysController.listKeys);
sdkKeysRouter.post(envKeysPath, requireAuth, requireRole('ADMIN'), sdkKeysController.createKey);
sdkKeysRouter.delete(
    '/sdk-keys/:id',
    requireAuth,
    requireRole('ADMIN'),
    sdkKeysController.revokeKey,
);
