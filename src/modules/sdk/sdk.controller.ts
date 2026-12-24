import type { Request, Response } from 'express';

import { sendConditional } from '../../lib/etag.js';
import { getSdk } from '../../middleware/sdk-auth.js';
import { streamVersions } from '../environments/environments.service.js';
import * as sdkService from './sdk.service.js';
import { evaluateSchema } from './sdk.validation.js';

export async function getConfig(req: Request, res: Response): Promise<void> {
    const { environmentId } = getSdk(req);
    const result = await sdkService.getServerConfig(environmentId, req.get('If-None-Match'));
    sendConditional(res, result.etag, result.config);
}

export async function stream(req: Request, res: Response): Promise<void> {
    await streamVersions(getSdk(req).environmentId, res);
}

export async function evaluate(req: Request, res: Response): Promise<void> {
    const { environmentId } = getSdk(req);
    const input = evaluateSchema.parse(req.body);
    const result = await sdkService.evaluateForClient(environmentId, input);
    res.json(result);
}
