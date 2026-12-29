import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';
import { prisma } from '../../src/lib/prisma-client.js';
import { disconnectDatabase, resetDatabase } from '../helpers/test-db.js';

const app = createApp();

interface Workspace {
    token: string;
    devEnvId: string;
    prodEnvId: string;
}

let ipCounter = 0;

// A single forwarded entry is read as the client IP, so a fresh forwarded IP keeps setup out of the shared register bucket.
async function setupWorkspace(email = 'owner@acme.test'): Promise<Workspace> {
    ipCounter += 1;
    const registered = await request(app)
        .post('/api/auth/register')
        .set('X-Forwarded-For', `192.0.2.${ipCounter}`)
        .send({ workspaceName: 'Acme', email, password: 'correct-horse-1' });
    expect(registered.status).toBe(201);

    const token: string = registered.body.token;
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    const envs: { id: string; key: string }[] = me.body.environments;

    return {
        token,
        devEnvId: envs.find((env) => env.key === 'development')?.id ?? '',
        prodEnvId: envs.find((env) => env.key === 'production')?.id ?? '',
    };
}

function api(token: string) {
    return {
        createFlag: (key: string) =>
            request(app)
                .post('/api/flags')
                .set('Authorization', `Bearer ${token}`)
                .send({ key, description: `${key} flag` }),
        get: (flagKey: string, envId: string) =>
            request(app)
                .get(`/api/flags/${flagKey}/envs/${envId}`)
                .set('Authorization', `Bearer ${token}`),
        put: (flagKey: string, envId: string, version: number | null, body: object) => {
            const req = request(app)
                .put(`/api/flags/${flagKey}/envs/${envId}`)
                .set('Authorization', `Bearer ${token}`);
            if (version !== null) {
                req.set('If-Match', `"${version}"`);
            }
            return req.send(body);
        },
        kill: (flagKey: string, envId: string) =>
            request(app)
                .post(`/api/flags/${flagKey}/envs/${envId}/kill`)
                .set('Authorization', `Bearer ${token}`),
        rollback: (flagKey: string, envId: string, version: number, auditEventId: string) =>
            request(app)
                .post(`/api/flags/${flagKey}/envs/${envId}/rollback`)
                .set('Authorization', `Bearer ${token}`)
                .set('If-Match', `"${version}"`)
                .send({ auditEventId }),
        audit: (flagKey: string, envId: string, cursor?: string) =>
            request(app)
                .get(`/api/flags/${flagKey}/envs/${envId}/audit`)
                .query(cursor ? { cursor } : {})
                .set('Authorization', `Bearer ${token}`),
    };
}

const halfRollout = { enabled: true, rolloutBps: 5000, rules: [] };
const withRule = {
    enabled: true,
    rolloutBps: 1000,
    rules: [
        {
            id: 'r_staff01',
            conditions: [{ attribute: 'email', op: 'endsWith', value: '@acme.test' }],
            serve: true,
        },
    ],
};

async function configRow(flagKey: string, environmentId: string) {
    return prisma.flagConfig.findFirstOrThrow({
        where: { environmentId, flag: { key: flagKey } },
    });
}

async function configVersion(environmentId: string): Promise<number> {
    const env = await prisma.environment.findUniqueOrThrow({ where: { id: environmentId } });
    return Number(env.configVersion);
}

let ws: Workspace;
let client: ReturnType<typeof api>;

beforeEach(async () => {
    await resetDatabase();
    ws = await setupWorkspace();
    client = api(ws.token);
    expect((await client.createFlag('checkout')).status).toBe(201);
});

afterAll(async () => {
    await disconnectDatabase();
});

describe('flag creation', () => {
    it('creates one config per env, CREATE audit events and bumps every env version', async () => {
        const list = await request(app)
            .get('/api/flags')
            .set('Authorization', `Bearer ${ws.token}`);

        expect(list.status).toBe(200);
        expect(list.body.flags).toHaveLength(1);
        expect(list.body.flags[0].environments).toMatchObject([
            { environmentKey: 'development', enabled: false, rolloutBps: 0, version: 1 },
            { environmentKey: 'production', enabled: false, rolloutBps: 0, version: 1 },
        ]);

        const created = await prisma.auditEvent.findMany({ where: { action: 'CREATE' } });
        expect(created).toHaveLength(2);
        expect(await configVersion(ws.devEnvId)).toBe(1);
        expect(await configVersion(ws.prodEnvId)).toBe(1);
    });

    it('rejects a duplicate key with 409', async () => {
        const res = await client.createFlag('checkout');
        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe('FLAG_KEY_TAKEN');
    });

    it('returns the config with an ETag of its version', async () => {
        const res = await client.get('checkout', ws.devEnvId);
        expect(res.status).toBe(200);
        expect(res.headers.etag).toBe('"1"');
        expect(res.body.config).toMatchObject({ flagKey: 'checkout', version: 1, rules: [] });
    });
});

describe('PUT config with If-Match', () => {
    it('updates, bumps versions and records the before/after snapshots', async () => {
        const res = await client.put('checkout', ws.devEnvId, 1, halfRollout);

        expect(res.status).toBe(200);
        expect(res.headers.etag).toBe('"2"');
        expect(res.body.config).toMatchObject({ ...halfRollout, version: 2 });
        expect(res.body.configVersion).toBe(2);

        const event = await prisma.auditEvent.findFirstOrThrow({ where: { action: 'UPDATE' } });
        expect(event).toMatchObject({ fromVersion: 1, toVersion: 2, after: halfRollout });
        expect(event.before).toEqual({ enabled: false, rolloutBps: 0, rules: [] });
    });

    it('requires If-Match', async () => {
        const res = await client.put('checkout', ws.devEnvId, null, halfRollout);
        expect(res.status).toBe(428);
    });

    it.each(['W/"1"', '1', '*'])(
        'rejects If-Match %s, which is not a strong version',
        async (tag) => {
            const res = await request(app)
                .put(`/api/flags/checkout/envs/${ws.devEnvId}`)
                .set('Authorization', `Bearer ${ws.token}`)
                .set('If-Match', tag)
                .send(halfRollout);

            expect(res.status).toBe(428);
            expect(res.body.error.code).toBe('PRECONDITION_REQUIRED');
            expect((await configRow('checkout', ws.devEnvId)).version).toBe(1);
        },
    );

    it('returns 412 on a stale version and leaves the row untouched', async () => {
        expect((await client.put('checkout', ws.devEnvId, 1, halfRollout)).status).toBe(200);

        const stale = await client.put('checkout', ws.devEnvId, 1, withRule);

        expect(stale.status).toBe(412);
        expect(stale.body.error.details).toEqual({ currentVersion: 2 });
        const row = await configRow('checkout', ws.devEnvId);
        expect(row).toMatchObject({ version: 2, rolloutBps: 5000, rules: [] });
        expect(await configVersion(ws.devEnvId)).toBe(2);
    });

    it('lets exactly one of two parallel writes on the same version win', async () => {
        const results = await Promise.all([
            client.put('checkout', ws.devEnvId, 1, halfRollout),
            client.put('checkout', ws.devEnvId, 1, withRule),
        ]);

        const statuses = results.map((res) => res.status).sort();
        expect(statuses).toEqual([200, 412]);
        expect((await configRow('checkout', ws.devEnvId)).version).toBe(2);
        expect(await prisma.auditEvent.count({ where: { action: 'UPDATE' } })).toBe(1);
    });

    it('rejects invalid rules before touching the database', async () => {
        const duplicateIds = { ...withRule, rules: [withRule.rules[0], withRule.rules[0]] };
        const tooMany = {
            ...withRule,
            rules: Array.from({ length: 21 }, (_, i) => ({
                ...withRule.rules[0],
                id: `r_rule${String(i).padStart(2, '0')}`,
            })),
        };

        expect((await client.put('checkout', ws.devEnvId, 1, duplicateIds)).status).toBe(400);
        expect((await client.put('checkout', ws.devEnvId, 1, tooMany)).status).toBe(400);
        expect(
            (await client.put('checkout', ws.devEnvId, 1, { ...halfRollout, rolloutBps: 10001 }))
                .status,
        ).toBe(400);
        expect((await configRow('checkout', ws.devEnvId)).version).toBe(1);
    });
});

describe('validation errors', () => {
    it('names the field and the problem of the first issue', async () => {
        const badAttribute = {
            ...withRule,
            rules: [
                {
                    ...withRule.rules[0],
                    conditions: [{ attribute: 'user country', op: 'in', values: ['IN'] }],
                },
            ],
        };

        const res = await client.put('checkout', ws.devEnvId, 1, badAttribute);

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
        expect(res.body.error.message).toBe(
            'rules.0.conditions.0.attribute: Invalid attribute name',
        );
    });

    it('rejects NUL characters with 400 in descriptions and rule values', async () => {
        const created = await request(app)
            .post('/api/flags')
            .set('Authorization', `Bearer ${ws.token}`)
            .send({ key: 'nul-flag', description: 'a\0b' });
        const saved = await client.put('checkout', ws.devEnvId, 1, {
            ...withRule,
            rules: [
                {
                    ...withRule.rules[0],
                    conditions: [{ attribute: 'country', op: 'in', values: ['I\0N'] }],
                },
            ],
        });

        expect(created.status).toBe(400);
        expect(created.body.error.message).toBe('description: Must not contain NUL characters');
        expect(saved.status).toBe(400);
        expect(await prisma.flag.count()).toBe(1);
        expect((await configRow('checkout', ws.devEnvId)).version).toBe(1);
    });
});

describe('kill switch', () => {
    it('always succeeds without If-Match and keeps rollout and rules', async () => {
        expect((await client.put('checkout', ws.devEnvId, 1, withRule)).status).toBe(200);

        const res = await client.kill('checkout', ws.devEnvId);

        expect(res.status).toBe(200);
        expect(res.body.config).toMatchObject({ enabled: false, rolloutBps: 1000, version: 3 });
        const event = await prisma.auditEvent.findFirstOrThrow({ where: { action: 'KILL' } });
        expect(event.before).toMatchObject({ enabled: true });
        expect(event.after).toMatchObject({ enabled: false, rules: withRule.rules });
    });

    it('still works, and PUT can repair the row, when stored rules fail the schema', async () => {
        const legacyRules = [{ id: 'bad', serve: true }];
        const row = await configRow('checkout', ws.devEnvId);
        await prisma.flagConfig.update({
            where: { flagId_environmentId: { flagId: row.flagId, environmentId: ws.devEnvId } },
            data: { enabled: true, rules: legacyRules },
        });

        const killed = await client.kill('checkout', ws.devEnvId);

        expect(killed.status).toBe(200);
        expect(killed.body.config).toMatchObject({ enabled: false, rules: [], version: 2 });
        const event = await prisma.auditEvent.findFirstOrThrow({ where: { action: 'KILL' } });
        expect(event.before).toEqual({ enabled: true, rolloutBps: 0, rules: legacyRules });
        expect(event.after).toEqual({ enabled: false, rolloutBps: 0, rules: legacyRules });

        const repaired = await client.put('checkout', ws.devEnvId, 2, withRule);
        expect(repaired.status).toBe(200);
        expect(repaired.body.config).toMatchObject({ ...withRule, version: 3 });
    });
});

describe('rollback', () => {
    it('restores a prior snapshot as a new ROLLBACK event with version++', async () => {
        expect((await client.put('checkout', ws.devEnvId, 1, halfRollout)).status).toBe(200);
        expect((await client.put('checkout', ws.devEnvId, 2, withRule)).status).toBe(200);
        const target = await prisma.auditEvent.findFirstOrThrow({
            where: { action: 'UPDATE', toVersion: 2 },
        });

        const res = await client.rollback('checkout', ws.devEnvId, 3, target.id.toString());

        expect(res.status).toBe(200);
        expect(res.body.config).toMatchObject({ ...halfRollout, version: 4 });
        expect(res.body.configVersion).toBe(4);
        const event = await prisma.auditEvent.findFirstOrThrow({ where: { action: 'ROLLBACK' } });
        expect(event).toMatchObject({ fromVersion: 3, toVersion: 4, restoredFromId: target.id });
        expect(event.after).toEqual(halfRollout);
    });

    it('returns 412 on a stale If-Match', async () => {
        expect((await client.put('checkout', ws.devEnvId, 1, halfRollout)).status).toBe(200);
        const created = await prisma.auditEvent.findFirstOrThrow({
            where: { action: 'CREATE', environmentId: ws.devEnvId },
        });

        const res = await client.rollback('checkout', ws.devEnvId, 1, created.id.toString());

        expect(res.status).toBe(412);
        expect((await configRow('checkout', ws.devEnvId)).version).toBe(2);
    });

    it('rejects a snapshot from another flag or another environment', async () => {
        expect((await client.createFlag('search')).status).toBe(201);
        const otherFlag = await prisma.auditEvent.findFirstOrThrow({
            where: { flag: { key: 'search' }, environmentId: ws.devEnvId },
        });
        const otherEnv = await prisma.auditEvent.findFirstOrThrow({
            where: { flag: { key: 'checkout' }, environmentId: ws.prodEnvId },
        });

        const crossFlag = await client.rollback(
            'checkout',
            ws.devEnvId,
            1,
            otherFlag.id.toString(),
        );
        const crossEnv = await client.rollback('checkout', ws.devEnvId, 1, otherEnv.id.toString());

        expect(crossFlag.status).toBe(404);
        expect(crossEnv.status).toBe(404);
        expect((await configRow('checkout', ws.devEnvId)).version).toBe(1);
    });

    it('re-validates an old snapshot that no longer passes the schema', async () => {
        const row = await configRow('checkout', ws.devEnvId);
        const legacy = await prisma.auditEvent.create({
            data: {
                workspaceId: (await prisma.workspace.findFirstOrThrow()).id,
                flagId: row.flagId,
                environmentId: ws.devEnvId,
                action: 'UPDATE',
                fromVersion: 1,
                toVersion: 1,
                before: { enabled: false, rolloutBps: 0, rules: [] },
                after: { enabled: true, rolloutBps: 0, rules: [{ id: 'bad', serve: true }] },
            },
        });

        const res = await client.rollback('checkout', ws.devEnvId, 1, legacy.id.toString());

        expect(res.status).toBe(422);
        expect((await configRow('checkout', ws.devEnvId)).version).toBe(1);
    });
});

describe('audit history', () => {
    it('pages newest first with a keyset cursor', async () => {
        for (let i = 0; i < 24; i += 1) {
            expect((await client.kill('checkout', ws.devEnvId)).status).toBe(200);
        }

        const first = await client.audit('checkout', ws.devEnvId);
        expect(first.status).toBe(200);
        expect(first.body.events).toHaveLength(20);
        expect(first.body.events[0]).toMatchObject({ action: 'KILL', toVersion: 25 });
        expect(first.body.nextCursor).toBe(first.body.events[19].id);

        const second = await client.audit('checkout', ws.devEnvId, first.body.nextCursor);
        expect(second.body.events).toHaveLength(5);
        expect(second.body.events[4]).toMatchObject({ action: 'CREATE', toVersion: 1 });
        expect(second.body.nextCursor).toBeNull();
    });
});

describe('flag access', () => {
    it('hides flags of other workspaces from the list, reads and history', async () => {
        const other = await setupWorkspace('owner@other.test');
        expect((await api(other.token).createFlag('other-flag')).status).toBe(201);

        const list = await request(app)
            .get('/api/flags')
            .set('Authorization', `Bearer ${ws.token}`);
        expect(list.body.flags.map((flag: { key: string }) => flag.key)).toEqual(['checkout']);

        const attempts = [
            await client.get('other-flag', ws.devEnvId),
            await client.get('other-flag', other.devEnvId),
            await client.audit('other-flag', other.devEnvId),
        ];
        for (const res of attempts) {
            expect(res.status).toBe(404);
            expect(res.body.error.code).toBe('FLAG_NOT_FOUND');
        }
    });

    it('lets a VIEWER read a flag but blocks every flag write with 403', async () => {
        const member = { email: 'viewer@acme.test', password: 'member-pass-1' };
        const added = await request(app)
            .post('/api/members')
            .set('Authorization', `Bearer ${ws.token}`)
            .send({ ...member, role: 'VIEWER' });
        expect(added.status).toBe(201);
        const login = await request(app).post('/api/auth/login').send(member);
        const viewer = api(login.body.token);
        const created = await prisma.auditEvent.findFirstOrThrow({
            where: { action: 'CREATE', environmentId: ws.devEnvId },
        });

        expect((await viewer.get('checkout', ws.devEnvId)).status).toBe(200);

        const writes = [
            await viewer.createFlag('sneaky'),
            await viewer.put('checkout', ws.devEnvId, 1, halfRollout),
            await viewer.kill('checkout', ws.devEnvId),
            await viewer.rollback('checkout', ws.devEnvId, 1, created.id.toString()),
        ];
        for (const res of writes) {
            expect(res.status).toBe(403);
            expect(res.body.error.code).toBe('FORBIDDEN');
        }
        expect(await prisma.flag.count()).toBe(1);
        expect((await configRow('checkout', ws.devEnvId)).version).toBe(1);
    });

    it('returns 404 when another workspace reads or changes a flag', async () => {
        const other = await setupWorkspace('owner@other.test');
        const outsider = api(other.token);

        const unknownFlag = await outsider.get('checkout', ws.devEnvId);
        expect(unknownFlag.status).toBe(404);
        expect(unknownFlag.body.error.code).toBe('FLAG_NOT_FOUND');

        // Owning a flag with the same key must not open the other workspace's environment.
        expect((await outsider.createFlag('checkout')).status).toBe(201);
        const attempts = [
            await outsider.get('checkout', ws.devEnvId),
            await outsider.audit('checkout', ws.devEnvId),
            await outsider.put('checkout', ws.devEnvId, 1, halfRollout),
            await outsider.kill('checkout', ws.devEnvId),
        ];
        for (const res of attempts) {
            expect(res.status).toBe(404);
            expect(res.body.error.code).toBe('ENVIRONMENT_NOT_FOUND');
        }
        expect((await configRow('checkout', ws.devEnvId)).version).toBe(1);
    });
});
