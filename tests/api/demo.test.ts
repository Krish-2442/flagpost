import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';
import { prisma } from '../../src/lib/prisma-client.js';
import { hashSdkKey } from '../../src/lib/sdk-key.js';
import { disconnectDatabase, resetDatabase } from '../helpers/test-db.js';

const app = createApp();
const HOUR_MS = 60 * 60 * 1000;

// A single forwarded entry is read as the client IP, so each test gets its own rate-limit bucket via a distinct forwarded IP.
function postDemo(ip: string) {
    return request(app).post('/api/demo').set('X-Forwarded-For', ip);
}

async function seedShape(workspaceId: string) {
    const flags = await prisma.flag.findMany({
        where: { workspaceId },
        orderBy: { key: 'asc' },
        include: { configs: { include: { environment: true } } },
    });

    return flags.map((flag) => ({
        key: flag.key,
        description: flag.description,
        configs: flag.configs
            .map((config) => ({
                env: config.environment.key,
                enabled: config.enabled,
                rolloutBps: config.rolloutBps,
                rules: config.rules,
                version: config.version,
            }))
            .sort((a, b) => a.env.localeCompare(b.env)),
    }));
}

beforeEach(async () => {
    await resetDatabase();
});

afterAll(async () => {
    await disconnectDatabase();
});

describe('POST /api/demo', () => {
    it('limits by the visitor IP behind three proxy hops, ignoring spoofed entries', async () => {
        for (let i = 1; i <= 5; i += 1) {
            const res = await postDemo(`192.0.2.${i}, 203.0.113.50, 172.70.0.${i}, 10.0.0.${i}`);
            expect(res.status).toBe(201);
        }

        const blocked = await postDemo('192.0.2.99, 203.0.113.50, 172.70.0.99, 10.0.0.99');

        expect(blocked.status).toBe(429);
    });

    it('creates a sandbox with a working token and a stored CLIENT key', async () => {
        const res = await postDemo('203.0.113.1');

        expect(res.status).toBe(201);
        expect(res.body.clientKey).toMatch(/^fp_cli_[0-9a-f]{8}_[0-9a-f]{32}$/);
        expect(res.body.environments.map((env: { key: string }) => env.key)).toEqual([
            'development',
            'production',
        ]);

        const me = await request(app)
            .get('/api/auth/me')
            .set('Authorization', `Bearer ${res.body.token}`);
        expect(me.status).toBe(200);
        expect(me.body.workspace.isDemo).toBe(true);
        expect(me.body.user.role).toBe('ADMIN');

        const keys = await prisma.sdkKey.findMany({ orderBy: { kind: 'asc' } });
        expect(keys.map((key) => key.kind)).toEqual(['SERVER', 'CLIENT']);
        const stored = keys.find((key) => key.kind === 'CLIENT');
        expect(stored?.keyHash).toBe(hashSdkKey(res.body.clientKey));
        expect(stored?.prefix).toBe(res.body.clientKey.slice(7, 15));
    });

    it('seeds an identical flag fixture every time', async () => {
        const first = await postDemo('203.0.113.2');
        const second = await postDemo('203.0.113.2');

        const firstShape = await seedShape(first.body.user.workspaceId);
        const secondShape = await seedShape(second.body.user.workspaceId);

        expect(firstShape).toEqual(secondShape);
        expect(firstShape.map((flag) => flag.key)).toEqual([
            'dark-mode',
            'new-checkout',
            'search-v2',
        ]);
        expect(firstShape[0]?.configs[0]?.rules).toEqual([
            {
                id: 'r_acme01',
                description: 'Acme staff',
                conditions: [{ attribute: 'email', op: 'endsWith', value: '@acme.test' }],
                serve: true,
            },
        ]);
        expect(
            await prisma.auditEvent.count({
                where: { workspaceId: first.body.user.workspaceId, action: 'CREATE' },
            }),
        ).toBe(6);
    });

    it('cascade-deletes demo workspaces older than 24h and keeps the rest', async () => {
        const old = new Date(Date.now() - 25 * HOUR_MS);
        const staleDemo = await prisma.workspace.create({
            data: {
                name: 'stale demo',
                isDemo: true,
                createdAt: old,
                users: { create: { email: 'stale@demo.test', passwordHash: 'x', role: 'ADMIN' } },
                environments: { create: [{ key: 'development' }] },
            },
        });
        const freshDemo = await prisma.workspace.create({
            data: { name: 'fresh demo', isDemo: true, createdAt: new Date(Date.now() - HOUR_MS) },
        });
        const oldReal = await prisma.workspace.create({
            data: { name: 'real', isDemo: false, createdAt: old },
        });

        const res = await postDemo('203.0.113.3');
        expect(res.status).toBe(201);

        const remaining = await prisma.workspace.findMany({ select: { id: true } });
        const ids = remaining.map((workspace) => workspace.id);
        expect(ids).not.toContain(staleDemo.id);
        expect(ids).toContain(freshDemo.id);
        expect(ids).toContain(oldReal.id);
        expect(await prisma.user.count({ where: { email: 'stale@demo.test' } })).toBe(0);
        expect(await prisma.environment.count({ where: { workspaceId: staleDemo.id } })).toBe(0);
    });

    it('returns 429 after 5 sandboxes from the same IP in 15 minutes', async () => {
        for (let i = 0; i < 5; i++) {
            const ok = await postDemo('203.0.113.4');
            expect(ok.status).toBe(201);
        }

        const limited = await postDemo('203.0.113.4');
        const otherIp = await postDemo('203.0.113.5');

        expect(limited.status).toBe(429);
        expect(limited.body.error.code).toBe('RATE_LIMITED');
        expect(otherIp.status).toBe(201);
    });
});
