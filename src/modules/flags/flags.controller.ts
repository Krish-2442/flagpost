import type { Request, Response } from 'express';

import { parseIfMatch, toEtag } from '../../lib/etag.js';
import { getAuth } from '../../middleware/require-auth.js';
import * as flagsService from './flags.service.js';
import type { ConfigWriteResult } from './flags.service.js';
import {
    auditQuerySchema,
    configParamsSchema,
    createFlagSchema,
    rollbackSchema,
    snapshotSchema,
} from './flags.validation.js';

function sendConfigWrite(res: Response, result: ConfigWriteResult): void {
    res.set('ETag', toEtag(result.config.version));
    res.json(result);
}

export async function listFlags(req: Request, res: Response): Promise<void> {
    const flags = await flagsService.listFlags(getAuth(req));
    res.json({ flags });
}

export async function createFlag(req: Request, res: Response): Promise<void> {
    const input = createFlagSchema.parse(req.body);
    const flag = await flagsService.createFlag(getAuth(req), input);
    res.status(201).json({ flag });
}

export async function getConfig(req: Request, res: Response): Promise<void> {
    const { flagKey, envId } = configParamsSchema.parse(req.params);
    const config = await flagsService.getFlagConfig(getAuth(req), flagKey, envId);
    res.set('ETag', toEtag(config.version));
    res.json({ config });
}

export async function updateConfig(req: Request, res: Response): Promise<void> {
    const { flagKey, envId } = configParamsSchema.parse(req.params);
    const snapshot = snapshotSchema.parse(req.body);
    const expectedVersion = parseIfMatch(req.get('If-Match'));

    const result = await flagsService.updateFlagConfig(
        getAuth(req),
        flagKey,
        envId,
        expectedVersion,
        snapshot,
    );
    sendConfigWrite(res, result);
}

export async function killConfig(req: Request, res: Response): Promise<void> {
    const { flagKey, envId } = configParamsSchema.parse(req.params);
    const result = await flagsService.killFlagConfig(getAuth(req), flagKey, envId);
    sendConfigWrite(res, result);
}

export async function rollbackConfig(req: Request, res: Response): Promise<void> {
    const { flagKey, envId } = configParamsSchema.parse(req.params);
    const { auditEventId } = rollbackSchema.parse(req.body);
    const expectedVersion = parseIfMatch(req.get('If-Match'));

    const result = await flagsService.rollbackFlagConfig(
        getAuth(req),
        flagKey,
        envId,
        expectedVersion,
        auditEventId,
    );
    sendConfigWrite(res, result);
}

export async function listAudit(req: Request, res: Response): Promise<void> {
    const { flagKey, envId } = configParamsSchema.parse(req.params);
    const { cursor } = auditQuerySchema.parse(req.query);
    const page = await flagsService.listAuditEvents(getAuth(req), flagKey, envId, cursor);
    res.json(page);
}
