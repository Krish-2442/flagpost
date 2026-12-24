import { Router } from 'express';

import { requireAuth } from '../../middleware/require-auth.js';
import * as environmentsController from './environments.controller.js';

export const environmentsRouter = Router();

environmentsRouter.get(
    '/environments/:envId/config',
    requireAuth,
    environmentsController.getConfig,
);
environmentsRouter.post('/stream-tickets', requireAuth, environmentsController.createStreamTicket);

// EventSource cannot send headers, so this route is authorised by a single-use ticket.
environmentsRouter.get('/environments/:envId/stream', environmentsController.streamVersions);
