import type { Request, Response } from 'express';
import { z } from 'zod';

import { sendConditional } from '../../lib/etag.js';
import { getAuth } from '../../middleware/require-auth.js';
import * as environmentsService from './environments.service.js';

const envParamsSchema = z.object({ envId: z.uuid() });

export async function getConfig(req: Request, res: Response): Promise<void> {
    const { envId } = envParamsSchema.parse(req.params);
    const result = await environmentsService.getDashboardConfig(
        getAuth(req),
        envId,
        req.get('If-None-Match'),
    );
    sendConditional(res, result.etag, result.config);
}
