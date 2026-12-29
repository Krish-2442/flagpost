import { AuditAction } from '../../generated/prisma/client.js';
import type { FlagConfig, Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../../lib/app-error.js';
import type { AuthContext } from '../../lib/jwt.js';
import { logger } from '../../lib/logger.js';
import { prisma } from '../../lib/prisma-client.js';
import * as sseHub from '../../lib/sse-hub.js';
import { isUniqueViolation } from '../auth/auth.service.js';
import { snapshotSchema } from './flags.validation.js';
import type { CreateFlagInput, SnapshotInput } from './flags.validation.js';

const AUDIT_PAGE_SIZE = 20;
const EMPTY_SNAPSHOT: SnapshotInput = { enabled: false, rolloutBps: 0, rules: [] };

const summaryInclude = {
    configs: {
        include: { environment: true },
        orderBy: { environment: { key: 'asc' } },
    },
} satisfies Prisma.FlagInclude;

type FlagWithConfigs = Prisma.FlagGetPayload<{ include: typeof summaryInclude }>;

export interface FlagSummary {
    key: string;
    description: string;
    createdAt: Date;
    environments: {
        environmentId: string;
        environmentKey: string;
        enabled: boolean;
        rolloutBps: number;
        version: number;
    }[];
}

export interface FlagConfigView extends SnapshotInput {
    flagKey: string;
    environmentId: string;
    version: number;
    updatedAt: Date;
}

export interface ConfigWriteResult {
    config: FlagConfigView;
    configVersion: number;
}

export interface AuditEventView {
    id: string;
    action: AuditAction;
    actorEmail: string | null;
    fromVersion: number | null;
    toVersion: number;
    before: Prisma.JsonValue | null;
    after: Prisma.JsonValue;
    restoredFromId: string | null;
    createdAt: Date;
}

export interface AuditPage {
    events: AuditEventView[];
    nextCursor: string | null;
}

interface ConfigTarget {
    workspaceId: string;
    flagId: string;
    flagKey: string;
    environmentId: string;
}

type ConfigChange =
    | { action: 'UPDATE'; expectedVersion: number; snapshot: SnapshotInput }
    | {
          action: 'ROLLBACK';
          expectedVersion: number;
          snapshot: SnapshotInput;
          restoredFromId: bigint;
      }
    | { action: 'KILL' };

interface LockedConfigRow {
    enabled: boolean;
    rolloutBps: number;
    rules: Prisma.InputJsonValue;
    version: number;
}

function toFlagSummary(flag: FlagWithConfigs): FlagSummary {
    return {
        key: flag.key,
        description: flag.description,
        createdAt: flag.createdAt,
        environments: flag.configs.map((config) => ({
            environmentId: config.environmentId,
            environmentKey: config.environment.key,
            enabled: config.enabled,
            rolloutBps: config.rolloutBps,
            version: config.version,
        })),
    };
}

// Unreadable rules serve the flag as off: ignoring them could turn on users that a rule blocks.
export function readStoredSnapshot(config: FlagConfig): SnapshotInput {
    const parsed = snapshotSchema.safeParse({
        enabled: config.enabled,
        rolloutBps: config.rolloutBps,
        rules: config.rules,
    });
    if (parsed.success) {
        return parsed.data;
    }

    logger.error(
        {
            flagId: config.flagId,
            environmentId: config.environmentId,
            issues: parsed.error.issues,
        },
        'Stored flag config is invalid, serving it as off',
    );
    return { enabled: false, rolloutBps: config.rolloutBps, rules: [] };
}

function toConfigView(flagKey: string, config: FlagConfig): FlagConfigView {
    return {
        flagKey,
        environmentId: config.environmentId,
        version: config.version,
        updatedAt: config.updatedAt,
        ...readStoredSnapshot(config),
    };
}

async function resolveTarget(
    auth: AuthContext,
    flagKey: string,
    environmentId: string,
): Promise<ConfigTarget> {
    const flag = await prisma.flag.findUnique({
        where: { workspaceId_key: { workspaceId: auth.workspaceId, key: flagKey } },
        select: { id: true },
    });
    if (!flag) {
        throw new AppError(404, 'FLAG_NOT_FOUND', `Flag ${flagKey} not found`);
    }

    const environment = await prisma.environment.findFirst({
        where: { id: environmentId, workspaceId: auth.workspaceId },
        select: { id: true },
    });
    if (!environment) {
        throw new AppError(404, 'ENVIRONMENT_NOT_FOUND', 'Environment not found');
    }

    return { workspaceId: auth.workspaceId, flagId: flag.id, flagKey, environmentId };
}

async function applyConfigChange(
    auth: AuthContext,
    target: ConfigTarget,
    change: ConfigChange,
): Promise<ConfigWriteResult> {
    const configId = { flagId: target.flagId, environmentId: target.environmentId };

    const result = await prisma.$transaction(async (tx) => {
        // FOR UPDATE serialises writers on this row; lock order is always flag_configs -> environments.
        const rows = await tx.$queryRaw<LockedConfigRow[]>`
            SELECT enabled, rollout_bps AS "rolloutBps", rules, version
            FROM flag_configs
            WHERE flag_id = ${target.flagId}::uuid AND environment_id = ${target.environmentId}::uuid
            FOR UPDATE
        `;
        const current = rows[0];
        if (!current) {
            throw new AppError(404, 'CONFIG_NOT_FOUND', 'Flag config not found');
        }

        // Kill skips the version check so an emergency off cannot fail on a stale version.
        if (change.action !== 'KILL' && change.expectedVersion !== current.version) {
            throw new AppError(412, 'VERSION_CONFLICT', 'Config was changed by someone else', {
                currentVersion: current.version,
            });
        }

        // Kept as stored, not validated, so a bad row can still be killed, repaired and audited.
        const before = {
            enabled: current.enabled,
            rolloutBps: current.rolloutBps,
            rules: current.rules,
        };
        const after = change.action === 'KILL' ? { ...before, enabled: false } : change.snapshot;

        const updated = await tx.flagConfig.update({
            where: { flagId_environmentId: configId },
            data: {
                enabled: after.enabled,
                rolloutBps: after.rolloutBps,
                rules: after.rules,
                version: current.version + 1,
                updatedById: auth.userId,
            },
        });

        const environment = await tx.environment.update({
            where: { id: target.environmentId },
            data: { configVersion: { increment: 1 } },
            select: { configVersion: true },
        });

        await tx.auditEvent.create({
            data: {
                workspaceId: target.workspaceId,
                ...configId,
                actorId: auth.userId,
                action: change.action,
                fromVersion: current.version,
                toVersion: updated.version,
                before,
                after,
                restoredFromId: change.action === 'ROLLBACK' ? change.restoredFromId : null,
            },
        });

        return {
            config: toConfigView(target.flagKey, updated),
            configVersion: Number(environment.configVersion),
        };
    });

    // Only after commit: a client refetching on this event must be able to read the new version.
    sseHub.broadcast(target.environmentId, result.configVersion);
    return result;
}

export async function listFlags(auth: AuthContext): Promise<FlagSummary[]> {
    const flags = await prisma.flag.findMany({
        where: { workspaceId: auth.workspaceId },
        orderBy: { key: 'asc' },
        include: summaryInclude,
    });
    return flags.map(toFlagSummary);
}

export async function createFlag(auth: AuthContext, input: CreateFlagInput): Promise<FlagSummary> {
    try {
        const { summary, bumped } = await prisma.$transaction(async (tx) => {
            const environments = await tx.environment.findMany({
                where: { workspaceId: auth.workspaceId },
                select: { id: true },
            });

            const flag = await tx.flag.create({
                data: {
                    workspaceId: auth.workspaceId,
                    key: input.key,
                    description: input.description,
                    configs: {
                        create: environments.map((env) => ({
                            environmentId: env.id,
                            updatedById: auth.userId,
                        })),
                    },
                },
                include: summaryInclude,
            });

            await tx.auditEvent.createMany({
                data: environments.map((env) => ({
                    workspaceId: auth.workspaceId,
                    flagId: flag.id,
                    environmentId: env.id,
                    actorId: auth.userId,
                    action: AuditAction.CREATE,
                    toVersion: 1,
                    after: EMPTY_SNAPSHOT,
                })),
            });

            // A new flag changes every environment's payload, so every SDK must see a new version.
            const bumped = await tx.environment.updateManyAndReturn({
                where: { workspaceId: auth.workspaceId },
                data: { configVersion: { increment: 1 } },
                select: { id: true, configVersion: true },
            });

            return { summary: toFlagSummary(flag), bumped };
        });

        for (const environment of bumped) {
            sseHub.broadcast(environment.id, Number(environment.configVersion));
        }
        return summary;
    } catch (err) {
        if (isUniqueViolation(err)) {
            throw new AppError(409, 'FLAG_KEY_TAKEN', `Flag ${input.key} already exists`);
        }
        throw err;
    }
}

export async function getFlagConfig(
    auth: AuthContext,
    flagKey: string,
    environmentId: string,
): Promise<FlagConfigView> {
    const target = await resolveTarget(auth, flagKey, environmentId);
    const config = await prisma.flagConfig.findUnique({
        where: { flagId_environmentId: { flagId: target.flagId, environmentId } },
    });
    if (!config) {
        throw new AppError(404, 'CONFIG_NOT_FOUND', 'Flag config not found');
    }
    return toConfigView(flagKey, config);
}

export async function updateFlagConfig(
    auth: AuthContext,
    flagKey: string,
    environmentId: string,
    expectedVersion: number,
    snapshot: SnapshotInput,
): Promise<ConfigWriteResult> {
    const target = await resolveTarget(auth, flagKey, environmentId);
    return applyConfigChange(auth, target, { action: 'UPDATE', expectedVersion, snapshot });
}

export async function killFlagConfig(
    auth: AuthContext,
    flagKey: string,
    environmentId: string,
): Promise<ConfigWriteResult> {
    const target = await resolveTarget(auth, flagKey, environmentId);
    return applyConfigChange(auth, target, { action: 'KILL' });
}

export async function rollbackFlagConfig(
    auth: AuthContext,
    flagKey: string,
    environmentId: string,
    expectedVersion: number,
    auditEventId: string,
): Promise<ConfigWriteResult> {
    const target = await resolveTarget(auth, flagKey, environmentId);

    // Scoping by flag + env rejects snapshots from other flags, envs and workspaces alike.
    const event = await prisma.auditEvent.findFirst({
        where: { id: BigInt(auditEventId), flagId: target.flagId, environmentId },
        select: { id: true, after: true },
    });
    if (!event) {
        throw new AppError(
            404,
            'AUDIT_EVENT_NOT_FOUND',
            'Audit event not found for this flag and environment',
        );
    }

    // Old snapshots are re-validated so a rollback never writes rules today's schema rejects.
    const parsed = snapshotSchema.safeParse(event.after);
    if (!parsed.success) {
        throw new AppError(422, 'SNAPSHOT_INVALID', 'This snapshot no longer passes validation');
    }

    return applyConfigChange(auth, target, {
        action: 'ROLLBACK',
        expectedVersion,
        snapshot: parsed.data,
        restoredFromId: event.id,
    });
}

export async function listAuditEvents(
    auth: AuthContext,
    flagKey: string,
    environmentId: string,
    cursor: string | undefined,
): Promise<AuditPage> {
    const target = await resolveTarget(auth, flagKey, environmentId);

    // Keyset pagination on id DESC rides the (flag_id, environment_id, id DESC) index.
    const events = await prisma.auditEvent.findMany({
        where: {
            flagId: target.flagId,
            environmentId,
            id: cursor ? { lt: BigInt(cursor) } : undefined,
        },
        orderBy: { id: 'desc' },
        take: AUDIT_PAGE_SIZE + 1,
        include: { actor: { select: { email: true } } },
    });

    const page = events.slice(0, AUDIT_PAGE_SIZE);
    const last = page[page.length - 1];
    const hasMore = events.length > AUDIT_PAGE_SIZE;

    return {
        events: page.map((event) => ({
            id: event.id.toString(),
            action: event.action,
            actorEmail: event.actor?.email ?? null,
            fromVersion: event.fromVersion,
            toVersion: event.toVersion,
            before: event.before,
            after: event.after,
            restoredFromId: event.restoredFromId?.toString() ?? null,
            createdAt: event.createdAt,
        })),
        nextCursor: hasMore && last ? last.id.toString() : null,
    };
}
