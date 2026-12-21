import type { Request, Response } from 'express';

import { getAuth } from '../../middleware/require-auth.js';
import * as sdkKeysService from './sdk-keys.service.js';
import { createSdkKeySchema, envParamsSchema, keyParamsSchema } from './sdk-keys.validation.js';

export async function listKeys(req: Request, res: Response): Promise<void> {
    const { envId } = envParamsSchema.parse(req.params);
    const keys = await sdkKeysService.listSdkKeys(getAuth(req), envId);
    res.json({ keys });
}

export async function createKey(req: Request, res: Response): Promise<void> {
    const { envId } = envParamsSchema.parse(req.params);
    const input = createSdkKeySchema.parse(req.body);
    const created = await sdkKeysService.createSdkKey(getAuth(req), envId, input);
    res.status(201).json(created);
}

export async function revokeKey(req: Request, res: Response): Promise<void> {
    const { id } = keyParamsSchema.parse(req.params);
    await sdkKeysService.revokeSdkKey(getAuth(req), id);
    res.status(204).end();
}
