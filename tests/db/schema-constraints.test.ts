import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { prisma } from '../../src/lib/prisma-client.js';
import { assertLocalTestDatabase } from '../helpers/db-guard.js';
import { disconnectDatabase, resetDatabase } from '../helpers/test-db.js';

interface Fixture {
    workspaceId: string;
    environmentId: string;
    flagId: string;
    userId: string;
}

async function createFixture(): Promise<Fixture> {
    const workspace = await prisma.workspace.create({ data: { name: 'Acme' } });
    const user = await prisma.user.create({
        data: {
            workspaceId: workspace.id,
            email: 'admin@acme.test',
            passwordHash: 'x',
            role: 'ADMIN',
        },
    });
    const environment = await prisma.environment.create({
        data: { workspaceId: workspace.id, key: 'production' },
    });
    const flag = await prisma.flag.create({
        data: { workspaceId: workspace.id, key: 'new-checkout' },
    });

    return {
        workspaceId: workspace.id,
        environmentId: environment.id,
        flagId: flag.id,
        userId: user.id,
    };
}

beforeEach(async () => {
    await resetDatabase();
});

afterAll(async () => {
    await disconnectDatabase();
});

describe('flag_configs constraints', () => {
    it('accepts the full rollout range and applies column defaults', async () => {
        const fx = await createFixture();

        const config = await prisma.flagConfig.create({
            data: { flagId: fx.flagId, environmentId: fx.environmentId, rolloutBps: 10000 },
        });

        expect(config).toMatchObject({ enabled: false, rolloutBps: 10000, rules: [], version: 1 });
    });

    it('rejects rollout_bps above 10000 and below 0', async () => {
        const fx = await createFixture();

        await expect(
            prisma.flagConfig.create({
                data: { flagId: fx.flagId, environmentId: fx.environmentId, rolloutBps: 10001 },
            }),
        ).rejects.toThrow(/flag_configs_rollout_bps_range/);
        await expect(
            prisma.flagConfig.create({
                data: { flagId: fx.flagId, environmentId: fx.environmentId, rolloutBps: -1 },
            }),
        ).rejects.toThrow(/flag_configs_rollout_bps_range/);
    });

    it('rejects rules that are not a JSON array and versions below 1', async () => {
        const fx = await createFixture();

        await expect(
            prisma.flagConfig.create({
                data: { flagId: fx.flagId, environmentId: fx.environmentId, rules: { id: 'r' } },
            }),
        ).rejects.toThrow(/flag_configs_rules_is_array/);
        await expect(
            prisma.flagConfig.create({
                data: { flagId: fx.flagId, environmentId: fx.environmentId, version: 0 },
            }),
        ).rejects.toThrow(/flag_configs_version_positive/);
    });
});

describe('key format and uniqueness', () => {
    it.each(['New-Checkout', '-leading-dash', 'has_underscore', 'has space'])(
        'rejects flag key %j',
        async (key) => {
            const fx = await createFixture();

            await expect(
                prisma.flag.create({ data: { workspaceId: fx.workspaceId, key } }),
            ).rejects.toThrow(/flags_key_format/);
        },
    );

    it('rejects environment keys that start with a digit', async () => {
        const fx = await createFixture();

        await expect(
            prisma.environment.create({ data: { workspaceId: fx.workspaceId, key: '1prod' } }),
        ).rejects.toThrow(/environments_key_format/);
    });

    it('rejects a duplicate environment key in one workspace but allows it in another', async () => {
        const fx = await createFixture();
        const other = await prisma.workspace.create({ data: { name: 'Other' } });

        await expect(
            prisma.environment.create({ data: { workspaceId: fx.workspaceId, key: 'production' } }),
        ).rejects.toMatchObject({ code: 'P2002' });
        await expect(
            prisma.environment.create({ data: { workspaceId: other.id, key: 'production' } }),
        ).resolves.toMatchObject({ key: 'production' });
    });

    it('rejects mixed-case emails so uniqueness stays case-insensitive', async () => {
        const fx = await createFixture();

        await expect(
            prisma.user.create({
                data: {
                    workspaceId: fx.workspaceId,
                    email: 'Admin@Acme.test',
                    passwordHash: 'x',
                    role: 'VIEWER',
                },
            }),
        ).rejects.toThrow(/users_email_lowercase/);
    });
});

describe('audit_events constraints', () => {
    const snapshot = { enabled: true, rolloutBps: 2500, rules: [] };

    it('requires a before snapshot on every non-CREATE event', async () => {
        const fx = await createFixture();

        await expect(
            prisma.auditEvent.create({
                data: {
                    workspaceId: fx.workspaceId,
                    flagId: fx.flagId,
                    environmentId: fx.environmentId,
                    action: 'UPDATE',
                    toVersion: 2,
                    after: snapshot,
                },
            }),
        ).rejects.toThrow(/audit_events_before_matches_action/);
    });

    it('allows restored_from_id only on ROLLBACK events', async () => {
        const fx = await createFixture();
        const base = {
            workspaceId: fx.workspaceId,
            flagId: fx.flagId,
            environmentId: fx.environmentId,
            actorId: fx.userId,
        };
        const created = await prisma.auditEvent.create({
            data: { ...base, action: 'CREATE', toVersion: 1, after: snapshot },
        });

        await expect(
            prisma.auditEvent.create({
                data: {
                    ...base,
                    action: 'UPDATE',
                    fromVersion: 1,
                    toVersion: 2,
                    before: snapshot,
                    after: snapshot,
                    restoredFromId: created.id,
                },
            }),
        ).rejects.toThrow(/audit_events_restore_only_on_rollback/);

        const rollback = await prisma.auditEvent.create({
            data: {
                ...base,
                action: 'ROLLBACK',
                fromVersion: 1,
                toVersion: 2,
                before: snapshot,
                after: snapshot,
                restoredFromId: created.id,
            },
        });
        expect(rollback.restoredFromId).toBe(created.id);
    });
});

describe('cascades', () => {
    it('deleting a workspace removes every dependent row', async () => {
        const fx = await createFixture();
        await prisma.flagConfig.create({
            data: { flagId: fx.flagId, environmentId: fx.environmentId, updatedById: fx.userId },
        });
        await prisma.auditEvent.create({
            data: {
                workspaceId: fx.workspaceId,
                flagId: fx.flagId,
                environmentId: fx.environmentId,
                actorId: fx.userId,
                action: 'CREATE',
                toVersion: 1,
                after: { enabled: false, rolloutBps: 0, rules: [] },
            },
        });
        await prisma.sdkKey.create({
            data: {
                environmentId: fx.environmentId,
                kind: 'SERVER',
                name: 'Backend',
                prefix: 'abcd1234',
                keyHash: 'a'.repeat(64),
            },
        });

        await prisma.workspace.delete({ where: { id: fx.workspaceId } });

        const counts = await Promise.all([
            prisma.user.count(),
            prisma.environment.count(),
            prisma.flag.count(),
            prisma.flagConfig.count(),
            prisma.auditEvent.count(),
            prisma.sdkKey.count(),
        ]);
        expect(counts).toEqual([0, 0, 0, 0, 0, 0]);
    });

    it('keeps flag history when the acting user is deleted', async () => {
        const fx = await createFixture();
        await prisma.flagConfig.create({
            data: { flagId: fx.flagId, environmentId: fx.environmentId, updatedById: fx.userId },
        });
        const after = { enabled: false, rolloutBps: 0, rules: [] };
        const event = await prisma.auditEvent.create({
            data: {
                workspaceId: fx.workspaceId,
                flagId: fx.flagId,
                environmentId: fx.environmentId,
                actorId: fx.userId,
                action: 'CREATE',
                toVersion: 1,
                after,
            },
        });

        await prisma.user.delete({ where: { id: fx.userId } });

        const history = await prisma.auditEvent.findMany();
        expect(history).toHaveLength(1);
        expect(history[0]).toMatchObject({ id: event.id, actorId: null, toVersion: 1, after });
        const config = await prisma.flagConfig.findFirstOrThrow();
        expect(config.updatedById).toBeNull();
    });
});

describe('test database guard', () => {
    it('accepts a local *_test database', () => {
        const url = 'postgresql://u:p@localhost:5433/flagpost_test';
        expect(assertLocalTestDatabase(url)).toBe(url);
    });

    it.each([
        ['remote host', 'postgresql://u:p@ep-cool.us-east-2.aws.neon.tech/flagpost_test'],
        ['dev database', 'postgresql://u:p@localhost:5433/flagpost'],
        ['missing url', undefined],
    ])('refuses a %s', (_label, url) => {
        expect(() => assertLocalTestDatabase(url)).toThrow(/Refusing/);
    });
});
