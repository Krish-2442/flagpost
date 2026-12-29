import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';
import { ifNoneMatchHits } from '../../src/lib/etag.js';
import { prisma } from '../../src/lib/prisma-client.js';
import { disconnectDatabase, resetDatabase } from '../helpers/test-db.js';

const app = createApp();

interface Workspace {
    token: string;
    devEnvId: string;
    prodEnvId: string;
}

let ipCounter = 0;

async function setupWorkspace(email = 'owner@acme.test'): Promise<Workspace> {
    ipCounter += 1;
    const registered = await request(app)
        .post('/api/auth/register')
        .set('X-Forwarded-For', `198.51.100.${ipCounter}`)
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

async function createKey(ws: Workspace, kind: 'SERVER' | 'CLIENT'): Promise<string> {
    const res = await request(app)
        .post(`/api/environments/${ws.devEnvId}/sdk-keys`)
        .set('Authorization', `Bearer ${ws.token}`)
        .send({ kind, name: `${kind} key` });
    expect(res.status).toBe(201);
    return res.body.plaintext;
}

async function createFlag(ws: Workspace, key: string): Promise<void> {
    const res = await request(app)
        .post('/api/flags')
        .set('Authorization', `Bearer ${ws.token}`)
        .send({ key });
    expect(res.status).toBe(201);
}

async function putConfig(ws: Workspace, flagKey: string, body: object): Promise<void> {
    const current = await request(app)
        .get(`/api/flags/${flagKey}/envs/${ws.devEnvId}`)
        .set('Authorization', `Bearer ${ws.token}`);
    const res = await request(app)
        .put(`/api/flags/${flagKey}/envs/${ws.devEnvId}`)
        .set('Authorization', `Bearer ${ws.token}`)
        .set('If-Match', current.headers.etag ?? '')
        .send(body);
    expect(res.status).toBe(200);
}

function sdkConfig(key: string, etag?: string) {
    const req = request(app).get('/sdk/v1/config').set('Authorization', `Bearer ${key}`);
    if (etag) {
        req.set('If-None-Match', etag);
    }
    return req;
}

function evaluate(key: string, body: object) {
    return request(app).post('/sdk/v1/evaluate').set('Authorization', `Bearer ${key}`).send(body);
}

const ruleConfig = {
    enabled: true,
    rolloutBps: 0,
    rules: [
        {
            id: 'r_staff1',
            conditions: [{ attribute: 'email', op: 'endsWith', value: '@acme.test' }],
            serve: true,
        },
    ],
};

beforeEach(async () => {
    await resetDatabase();
});

afterAll(async () => {
    await disconnectDatabase();
});

describe('ifNoneMatchHits', () => {
    it('matches exact, weak, listed and wildcard tags only', () => {
        expect(ifNoneMatchHits('"3"', '"3"')).toBe(true);
        expect(ifNoneMatchHits('W/"3"', '"3"')).toBe(true);
        expect(ifNoneMatchHits('"1", "3"', '"3"')).toBe(true);
        expect(ifNoneMatchHits('*', '"3"')).toBe(true);
        expect(ifNoneMatchHits('"33"', '"3"')).toBe(false);
        expect(ifNoneMatchHits(undefined, '"3"')).toBe(false);
    });
});

describe('SDK key management', () => {
    it('shows the plaintext once and lists keys by prefix only', async () => {
        const ws = await setupWorkspace();
        const plaintext = await createKey(ws, 'SERVER');
        expect(plaintext).toMatch(/^fp_srv_[0-9a-f]{8}_[0-9a-f]{32}$/);

        const list = await request(app)
            .get(`/api/environments/${ws.devEnvId}/sdk-keys`)
            .set('Authorization', `Bearer ${ws.token}`);
        expect(list.status).toBe(200);
        expect(list.body.keys).toHaveLength(1);
        expect(list.body.keys[0].prefix).toBe(plaintext.slice(7, 15));
        expect(JSON.stringify(list.body)).not.toContain(plaintext);
        expect(list.body.keys[0]).not.toHaveProperty('keyHash');
    });

    it('blocks non-admins and other workspaces', async () => {
        const owner = await setupWorkspace();
        const member = await request(app)
            .post('/api/members')
            .set('Authorization', `Bearer ${owner.token}`)
            .send({ email: 'dev@acme.test', role: 'EDITOR', password: 'correct-horse-2' });
        expect(member.status).toBe(201);

        const login = await request(app)
            .post('/api/auth/login')
            .set('X-Forwarded-For', '203.0.113.9')
            .send({ email: 'dev@acme.test', password: 'correct-horse-2' });
        const editorList = await request(app)
            .get(`/api/environments/${owner.devEnvId}/sdk-keys`)
            .set('Authorization', `Bearer ${login.body.token}`);
        expect(editorList.status).toBe(403);

        const other = await setupWorkspace('other@corp.test');
        const crossList = await request(app)
            .get(`/api/environments/${owner.devEnvId}/sdk-keys`)
            .set('Authorization', `Bearer ${other.token}`);
        expect(crossList.status).toBe(404);
    });

    it.each(['VIEWER', 'EDITOR'])('blocks a %s from creating or revoking keys', async (role) => {
        const ws = await setupWorkspace();
        const plaintext = await createKey(ws, 'SERVER');
        const key = await prisma.sdkKey.findFirstOrThrow({ where: { environmentId: ws.devEnvId } });
        const member = { email: 'member@acme.test', password: 'correct-horse-2' };
        await request(app)
            .post('/api/members')
            .set('Authorization', `Bearer ${ws.token}`)
            .send({ ...member, role });
        const login = await request(app).post('/api/auth/login').send(member);
        expect(login.status).toBe(200);
        const auth = `Bearer ${login.body.token}`;

        const create = await request(app)
            .post(`/api/environments/${ws.devEnvId}/sdk-keys`)
            .set('Authorization', auth)
            .send({ kind: 'CLIENT', name: 'Sneaky' });
        const revoke = await request(app)
            .delete(`/api/sdk-keys/${key.id}`)
            .set('Authorization', auth);

        expect(create.status).toBe(403);
        expect(revoke.status).toBe(403);
        expect(await prisma.sdkKey.count()).toBe(1);
        expect((await sdkConfig(plaintext)).status).toBe(200);
    });

    it('does not let another workspace revoke a key', async () => {
        const owner = await setupWorkspace();
        const other = await setupWorkspace('other@corp.test');
        const plaintext = await createKey(owner, 'SERVER');
        const key = await prisma.sdkKey.findFirstOrThrow({
            where: { environmentId: owner.devEnvId },
        });

        const revoke = await request(app)
            .delete(`/api/sdk-keys/${key.id}`)
            .set('Authorization', `Bearer ${other.token}`);

        expect(revoke.status).toBe(404);
        expect(revoke.body.error.code).toBe('SDK_KEY_NOT_FOUND');
        expect((await sdkConfig(plaintext)).status).toBe(200);
    });

    it('rejects a NUL character in the key name with 400', async () => {
        const ws = await setupWorkspace();

        const res = await request(app)
            .post(`/api/environments/${ws.devEnvId}/sdk-keys`)
            .set('Authorization', `Bearer ${ws.token}`)
            .send({ kind: 'SERVER', name: 'a\0b' });

        expect(res.status).toBe(400);
        expect(res.body.error.message).toBe('name: Must not contain NUL characters');
    });
});

describe('GET /sdk/v1/config', () => {
    it('returns 304 on a matching ETag and 200 with new rules after a PUT', async () => {
        const ws = await setupWorkspace();
        await createFlag(ws, 'new-checkout');
        const key = await createKey(ws, 'SERVER');

        const first = await sdkConfig(key);
        expect(first.status).toBe(200);
        expect(first.headers['cache-control']).toBe('no-cache');
        expect(first.body.flags['new-checkout']).toEqual({
            enabled: false,
            rolloutBps: 0,
            rules: [],
        });
        const etag = first.headers.etag ?? '';
        expect(etag).toBe(`"${first.body.version}"`);

        const cached = await sdkConfig(key, etag);
        expect(cached.status).toBe(304);
        expect(cached.text).toBeFalsy();
        expect(cached.headers.etag).toBe(etag);

        await putConfig(ws, 'new-checkout', ruleConfig);

        const fresh = await sdkConfig(key, etag);
        expect(fresh.status).toBe(200);
        expect(fresh.headers.etag).toBe(`"${first.body.version + 1}"`);
        expect(fresh.body.flags['new-checkout']).toEqual(ruleConfig);
    });

    it('serves a flag with invalid stored rules as off without failing the others', async () => {
        const ws = await setupWorkspace();
        await createFlag(ws, 'dark-mode');
        await createFlag(ws, 'new-checkout');
        await putConfig(ws, 'dark-mode', ruleConfig);
        await prisma.flagConfig.updateMany({
            where: { environmentId: ws.devEnvId, flag: { key: 'new-checkout' } },
            data: { enabled: true, rolloutBps: 10_000, rules: [{ id: 'bad', serve: false }] },
        });

        const res = await sdkConfig(await createKey(ws, 'SERVER'));

        expect(res.status).toBe(200);
        expect(res.body.flags['dark-mode']).toEqual(ruleConfig);
        expect(res.body.flags['new-checkout']).toMatchObject({ enabled: false, rules: [] });
    });

    it('rejects CLIENT keys with 403', async () => {
        const ws = await setupWorkspace();
        const clientKey = await createKey(ws, 'CLIENT');

        const res = await sdkConfig(clientKey);
        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe('WRONG_SDK_KEY_KIND');
    });

    it('returns 401 for revoked, malformed, missing and forged keys', async () => {
        const ws = await setupWorkspace();
        const key = await createKey(ws, 'SERVER');
        // Same prefix, different secret: passes the format check but fails the hash compare.
        const forged = key.slice(0, -1) + (key.endsWith('0') ? '1' : '0');

        expect((await sdkConfig('not-a-key')).status).toBe(401);
        expect((await request(app).get('/sdk/v1/config')).status).toBe(401);
        expect((await sdkConfig(forged)).body.error.code).toBe('INVALID_SDK_KEY');
        expect((await sdkConfig(key)).status).toBe(200);

        const keys = await prisma.sdkKey.findMany({ where: { environmentId: ws.devEnvId } });
        const revoke = await request(app)
            .delete(`/api/sdk-keys/${keys[0]?.id}`)
            .set('Authorization', `Bearer ${ws.token}`);
        expect(revoke.status).toBe(204);

        const revoked = await sdkConfig(key);
        expect(revoked.status).toBe(401);
        expect(revoked.body.error.code).toBe('SDK_KEY_REVOKED');
    });

    it('records last_used_at on successful use', async () => {
        const ws = await setupWorkspace();
        const key = await createKey(ws, 'SERVER');

        await sdkConfig(key);
        const stored = await prisma.sdkKey.findFirst({ where: { environmentId: ws.devEnvId } });
        expect(stored?.lastUsedAt).toBeInstanceOf(Date);
    });
});

describe('GET /api/environments/:envId/config', () => {
    it('serves the dashboard with ETag/304 and refreshes after a kill', async () => {
        const ws = await setupWorkspace();
        await createFlag(ws, 'dark-mode');
        await putConfig(ws, 'dark-mode', ruleConfig);
        const auth = `Bearer ${ws.token}`;
        const path = `/api/environments/${ws.devEnvId}/config`;

        const first = await request(app).get(path).set('Authorization', auth);
        expect(first.status).toBe(200);
        expect(first.body.flags['dark-mode'].rules).toHaveLength(1);

        const etag = first.headers.etag ?? '';
        const cached = await request(app)
            .get(path)
            .set('Authorization', auth)
            .set('If-None-Match', etag);
        expect(cached.status).toBe(304);

        await request(app)
            .post(`/api/flags/dark-mode/envs/${ws.devEnvId}/kill`)
            .set('Authorization', auth);
        const fresh = await request(app)
            .get(path)
            .set('Authorization', auth)
            .set('If-None-Match', etag);
        expect(fresh.status).toBe(200);
        expect(fresh.body.flags['dark-mode'].enabled).toBe(false);
    });

    it('hides environments from other workspaces', async () => {
        const owner = await setupWorkspace();
        const other = await setupWorkspace('other@corp.test');

        const res = await request(app)
            .get(`/api/environments/${owner.devEnvId}/config`)
            .set('Authorization', `Bearer ${other.token}`);
        expect(res.status).toBe(404);
    });
});

describe('POST /sdk/v1/evaluate', () => {
    it('accepts any origin, while the other SDK routes keep the allowlist', async () => {
        const origin = 'https://shop.example';
        const preflight = await request(app)
            .options('/sdk/v1/evaluate')
            .set('Origin', origin)
            .set('Access-Control-Request-Method', 'POST');
        const evaluated = await request(app).post('/sdk/v1/evaluate').set('Origin', origin);
        const config = await request(app).get('/sdk/v1/config').set('Origin', origin);

        expect(preflight.status).toBe(204);
        expect(preflight.headers['access-control-allow-origin']).toBe('*');
        expect(evaluated.headers['access-control-allow-origin']).toBe('*');
        expect(config.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('returns decisions with explain traces and never exposes rules', async () => {
        const ws = await setupWorkspace();
        await createFlag(ws, 'dark-mode');
        await createFlag(ws, 'search-v2');
        await putConfig(ws, 'dark-mode', ruleConfig);
        const clientKey = await createKey(ws, 'CLIENT');

        const res = await evaluate(clientKey, {
            context: { key: 'user-001', attributes: { email: 'ana@acme.test' } },
        });
        expect(res.status).toBe(200);
        expect(res.body.evaluations['dark-mode']).toMatchObject({
            enabled: true,
            reason: 'RULE_MATCH',
            matchedRuleId: 'r_staff1',
        });
        expect(res.body.evaluations['search-v2'].reason).toBe('FLAG_OFF');
        expect(typeof res.body.evaluations['search-v2'].bucket).toBe('number');

        const raw = JSON.stringify(res.body);
        expect(raw).not.toContain('rules');
        expect(raw).not.toContain('conditions');
        expect(raw).not.toContain('@acme.test');
    });

    it('limits output to requested flags and reports unknown ones', async () => {
        const ws = await setupWorkspace();
        await createFlag(ws, 'dark-mode');
        await createFlag(ws, 'search-v2');
        const clientKey = await createKey(ws, 'CLIENT');

        const res = await evaluate(clientKey, {
            context: { key: 'user-002' },
            flagKeys: ['dark-mode', 'ghost-flag', 'constructor'],
        });
        expect(res.status).toBe(200);
        expect(Object.keys(res.body.evaluations)).toEqual([
            'dark-mode',
            'ghost-flag',
            'constructor',
        ]);
        expect(res.body.evaluations['ghost-flag'].reason).toBe('FLAG_NOT_FOUND');
        expect(res.body.evaluations['constructor'].reason).toBe('FLAG_NOT_FOUND');
    });

    it('rejects SERVER keys and invalid contexts', async () => {
        const ws = await setupWorkspace();
        const serverKey = await createKey(ws, 'SERVER');
        const clientKey = await createKey(ws, 'CLIENT');

        expect((await evaluate(serverKey, { context: { key: 'u1' } })).status).toBe(403);
        expect((await evaluate(clientKey, { context: { key: '' } })).status).toBe(400);
        expect(
            (await evaluate(clientKey, { context: { key: 'u1', attributes: { tags: ['a'] } } }))
                .status,
        ).toBe(400);
    });
});
