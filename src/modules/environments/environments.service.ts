import type { Response } from 'express';

import type { FlagSnapshot } from '../../../shared/flag-types.js';
import { AppError } from '../../lib/app-error.js';
import { ifNoneMatchHits, toEtag } from '../../lib/etag.js';
import type { AuthContext } from '../../lib/jwt.js';
import { logger } from '../../lib/logger.js';
import { prisma } from '../../lib/prisma-client.js';
import * as sseHub from '../../lib/sse-hub.js';
import { consumeStreamTicket, issueStreamTicket } from '../../lib/stream-tickets.js';
import { snapshotSchema } from '../flags/flags.validation.js';

export interface EnvironmentConfig {
    environmentId: string;
    version: number;
    flags: Record<string, FlagSnapshot>;
}

export interface ConditionalConfig {
    etag: string;
    config: EnvironmentConfig | null;
}

export async function buildEnvironmentConfig(
    environmentId: string,
    version: number,
): Promise<EnvironmentConfig> {
    const configs = await prisma.flagConfig.findMany({
        where: { environmentId },
        include: { flag: { select: { key: true } } },
        orderBy: { flag: { key: 'asc' } },
    });

    const flags: Record<string, FlagSnapshot> = {};
    for (const config of configs) {
        flags[config.flag.key] = snapshotSchema.parse({
            enabled: config.enabled,
            rolloutBps: config.rolloutBps,
            rules: config.rules,
        });
    }

    return { environmentId, version, flags };
}

// The version is read before the flags, so a payload can only be newer than its ETag, never older;
// the worst case is one extra refetch on the next version event.
export async function resolveConditionalConfig(
    environmentId: string,
    configVersion: bigint,
    ifNoneMatch: string | undefined,
): Promise<ConditionalConfig> {
    const etag = toEtag(configVersion);
    if (ifNoneMatchHits(ifNoneMatch, etag)) {
        return { etag, config: null };
    }

    const config = await buildEnvironmentConfig(environmentId, Number(configVersion));
    return { etag, config };
}

export async function getDashboardConfig(
    auth: AuthContext,
    environmentId: string,
    ifNoneMatch: string | undefined,
): Promise<ConditionalConfig> {
    const environment = await prisma.environment.findFirst({
        where: { id: environmentId, workspaceId: auth.workspaceId },
        select: { configVersion: true },
    });
    if (!environment) {
        throw new AppError(404, 'ENVIRONMENT_NOT_FOUND', 'Environment not found');
    }

    return resolveConditionalConfig(environmentId, environment.configVersion, ifNoneMatch);
}

export async function createStreamTicket(
    auth: AuthContext,
    environmentId: string,
): Promise<string> {
    const environment = await prisma.environment.findFirst({
        where: { id: environmentId, workspaceId: auth.workspaceId },
        select: { id: true },
    });
    if (!environment) {
        throw new AppError(404, 'ENVIRONMENT_NOT_FOUND', 'Environment not found');
    }

    return issueStreamTicket(auth.userId, environment.id);
}

export function redeemStreamTicket(ticket: string, environmentId: string): void {
    const entry = consumeStreamTicket(ticket);
    if (!entry || entry.environmentId !== environmentId) {
        throw new AppError(
            401,
            'INVALID_STREAM_TICKET',
            'Stream ticket is invalid, expired or already used',
        );
    }
}

export async function streamVersions(environmentId: string, res: Response): Promise<void> {
    // Subscribe before reading, so a commit between the two is broadcast instead of missed.
    sseHub.subscribe(environmentId, res);

    try {
        const environment = await prisma.environment.findUniqueOrThrow({
            where: { id: environmentId },
            select: { configVersion: true },
        });
        sseHub.sendVersion(res, Number(environment.configVersion));
    } catch (err) {
        // Headers are already sent, so ending the stream is the only way to make clients retry.
        logger.error({ err, environmentId }, 'Could not read the initial stream version');
        res.end();
    }
}
