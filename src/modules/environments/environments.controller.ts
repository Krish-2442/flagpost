import type { Request, Response } from 'express';
import { z } from 'zod';

import { sendConditional } from '../../lib/etag.js';
import { TICKET_TTL_SECONDS } from '../../lib/stream-tickets.js';
import { getAuth } from '../../middleware/require-auth.js';
import * as environmentsService from './environments.service.js';

const envParamsSchema = z.object({ envId: z.uuid() });
const streamTicketSchema = z.object({ environmentId: z.uuid() });
const streamQuerySchema = z.object({ ticket: z.string().max(64) });

export async function getConfig(req: Request, res: Response): Promise<void> {
    const { envId } = envParamsSchema.parse(req.params);
    const result = await environmentsService.getDashboardConfig(
        getAuth(req),
        envId,
        req.get('If-None-Match'),
    );
    sendConditional(res, result.etag, result.config);
}

export async function createStreamTicket(req: Request, res: Response): Promise<void> {
    const { environmentId } = streamTicketSchema.parse(req.body);
    const ticket = await environmentsService.createStreamTicket(getAuth(req), environmentId);
    res.json({ ticket, expiresIn: TICKET_TTL_SECONDS });
}

export async function streamVersions(req: Request, res: Response): Promise<void> {
    const { envId } = envParamsSchema.parse(req.params);
    const { ticket } = streamQuerySchema.parse(req.query);
    environmentsService.redeemStreamTicket(ticket, envId);
    await environmentsService.streamVersions(envId, res);
}
