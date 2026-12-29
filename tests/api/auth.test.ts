import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { prisma } from '../../src/lib/prisma-client.js';
import { hashPassword, verifyPassword } from '../../src/lib/password.js';
import { signToken } from '../../src/lib/jwt.js';
import type { AuthContext } from '../../src/lib/jwt.js';
import { disconnectDatabase, resetDatabase } from '../helpers/test-db.js';

const app = createApp();
const HOUR_MS = 60 * 60 * 1000;

const owner = { workspaceName: 'Acme', email: 'Owner@Acme.test', password: 'correct-horse-1' };

let ipCounter = 0;

// A single forwarded entry is read as the client IP, so a fresh forwarded IP keeps helper calls out of the shared register bucket.
async function registerOwner(): Promise<{ token: string; workspaceId: string }> {
    ipCounter += 1;
    const res = await request(app)
        .post('/api/auth/register')
        .set('X-Forwarded-For', `198.51.100.${ipCounter}`)
        .send(owner);
    expect(res.status).toBe(201);
    return { token: res.body.token, workspaceId: res.body.user.workspaceId };
}

async function addMember(adminToken: string, email: string, role: string): Promise<string> {
    const created = await request(app)
        .post('/api/members')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ email, role, password: 'member-pass-1' });
    expect(created.status).toBe(201);

    const login = await request(app)
        .post('/api/auth/login')
        .send({ email, password: 'member-pass-1' });
    expect(login.status).toBe(200);
    return login.body.token;
}

async function signTokenHoursAgo(auth: AuthContext, hours: number): Promise<string> {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() - hours * HOUR_MS });
    const token = await signToken(auth);
    vi.useRealTimers();
    return token;
}

beforeEach(async () => {
    await resetDatabase();
});

afterEach(() => {
    vi.useRealTimers();
});

afterAll(async () => {
    await disconnectDatabase();
});

describe('password hashing', () => {
    it('verifies the right password and rejects a wrong or malformed hash', async () => {
        const stored = await hashPassword('s3cret-pass');

        expect(stored).toMatch(/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
        expect(await verifyPassword('s3cret-pass', stored)).toBe(true);
        expect(await verifyPassword('s3cret-pasS', stored)).toBe(false);
        expect(await verifyPassword('s3cret-pass', 'bcrypt$abc$def')).toBe(false);
    });
});

describe('POST /api/auth/register', () => {
    it('creates an ADMIN with a lowercase email and seeds development + production', async () => {
        const res = await request(app).post('/api/auth/register').send(owner);

        expect(res.status).toBe(201);
        expect(res.body.user).toMatchObject({ email: 'owner@acme.test', role: 'ADMIN' });
        expect(res.body.user.passwordHash).toBeUndefined();

        const envs = await prisma.environment.findMany({
            where: { workspaceId: res.body.user.workspaceId },
            orderBy: { key: 'asc' },
        });
        expect(envs.map((env) => env.key)).toEqual(['development', 'production']);
    });

    it('rejects a duplicate email with 409 regardless of case', async () => {
        await registerOwner();

        const res = await request(app)
            .post('/api/auth/register')
            .send({ ...owner, email: 'OWNER@acme.test' });

        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe('EMAIL_TAKEN');
        expect(await prisma.workspace.count()).toBe(1);
    });

    it('rejects a short password with 400', async () => {
        const res = await request(app)
            .post('/api/auth/register')
            .send({ ...owner, password: 'short' });

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
        expect(res.body.error.message).toMatch(/^password: /);
    });

    it('rejects a NUL character in the workspace name with 400', async () => {
        const res = await request(app)
            .post('/api/auth/register')
            .send({ ...owner, workspaceName: 'Ac\0me' });

        expect(res.status).toBe(400);
        expect(res.body.error.message).toBe('workspaceName: Must not contain NUL characters');
        expect(await prisma.workspace.count()).toBe(0);
    });

    it('returns 429 after 10 attempts from the same IP in 15 minutes', async () => {
        const body = { ...owner, password: 'short' };

        for (let i = 0; i < 10; i++) {
            const res = await request(app)
                .post('/api/auth/register')
                .set('X-Forwarded-For', '203.0.113.9')
                .send(body);
            expect(res.status).toBe(400);
        }

        const limited = await request(app)
            .post('/api/auth/register')
            .set('X-Forwarded-For', '203.0.113.9')
            .send(body);
        const otherIp = await request(app)
            .post('/api/auth/register')
            .set('X-Forwarded-For', '203.0.113.10')
            .send(body);

        expect(limited.status).toBe(429);
        expect(limited.body.error.code).toBe('RATE_LIMITED');
        expect(otherIp.status).toBe(400);
    });
});

describe('POST /api/auth/login', () => {
    it('returns a token that works on /api/auth/me', async () => {
        await registerOwner();

        const login = await request(app)
            .post('/api/auth/login')
            .send({ email: 'owner@acme.test', password: owner.password });
        expect(login.status).toBe(200);

        const me = await request(app)
            .get('/api/auth/me')
            .set('Authorization', `Bearer ${login.body.token}`);
        expect(me.status).toBe(200);
        expect(me.body.workspace).toMatchObject({ name: 'Acme', isDemo: false });
        expect(me.body.environments).toHaveLength(2);
        expect(me.body.environments[0]).toMatchObject({ key: 'development', configVersion: 0 });
    });

    it('returns the same 401 for a wrong password and an unknown email', async () => {
        await registerOwner();

        const wrongPassword = await request(app)
            .post('/api/auth/login')
            .send({ email: 'owner@acme.test', password: 'not-the-password' });
        const unknownEmail = await request(app)
            .post('/api/auth/login')
            .send({ email: 'nobody@acme.test', password: owner.password });

        expect(wrongPassword.status).toBe(401);
        expect(unknownEmail.status).toBe(401);
        expect(wrongPassword.body).toEqual(unknownEmail.body);
    });

    it('returns 429 after 10 attempts from one IP, even with the right password', async () => {
        await registerOwner();
        const right = { email: 'owner@acme.test', password: owner.password };

        for (let i = 0; i < 10; i++) {
            const res = await request(app)
                .post('/api/auth/login')
                .set('X-Forwarded-For', '203.0.113.20')
                .send({ ...right, password: 'not-the-password' });
            expect(res.status).toBe(401);
        }

        const limited = await request(app)
            .post('/api/auth/login')
            .set('X-Forwarded-For', '203.0.113.20')
            .send(right);
        const otherIp = await request(app)
            .post('/api/auth/login')
            .set('X-Forwarded-For', '203.0.113.21')
            .send(right);

        expect(limited.status).toBe(429);
        expect(limited.body.error.code).toBe('RATE_LIMITED');
        expect(otherIp.status).toBe(200);
    });
});

describe('GET /api/auth/me', () => {
    it('rejects a missing, malformed or forged token with 401', async () => {
        const missing = await request(app).get('/api/auth/me');
        const malformed = await request(app)
            .get('/api/auth/me')
            .set('Authorization', 'Bearer not-a-jwt');
        const forged = await request(app)
            .get('/api/auth/me')
            .set('Authorization', `Bearer ${(await registerOwner()).token}x`);

        expect(missing.status).toBe(401);
        expect(malformed.status).toBe(401);
        expect(forged.status).toBe(401);
    });

    it('accepts a token until 12 hours after sign-in and rejects it afterwards', async () => {
        const { workspaceId } = await registerOwner();
        const user = await prisma.user.findFirstOrThrow({ where: { workspaceId } });
        const auth: AuthContext = { userId: user.id, workspaceId, role: 'ADMIN' };
        const recent = await signTokenHoursAgo(auth, 11);
        const expired = await signTokenHoursAgo(auth, 13);

        const accepted = await request(app)
            .get('/api/auth/me')
            .set('Authorization', `Bearer ${recent}`);
        const rejected = await request(app)
            .get('/api/auth/me')
            .set('Authorization', `Bearer ${expired}`);

        expect(accepted.status).toBe(200);
        expect(rejected.status).toBe(401);
        expect(rejected.body.error.code).toBe('UNAUTHORIZED');
    });

    it('rejects a valid token whose user was deleted', async () => {
        const token = await signToken({
            userId: '00000000-0000-0000-0000-000000000000',
            workspaceId: '00000000-0000-0000-0000-000000000000',
            role: 'ADMIN',
        });

        const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);

        expect(res.status).toBe(401);
    });
});

describe('POST /api/members', () => {
    it('lets an ADMIN add a member to the same workspace', async () => {
        const { token, workspaceId } = await registerOwner();

        const res = await request(app)
            .post('/api/members')
            .set('Authorization', `Bearer ${token}`)
            .send({ email: 'Dev@Acme.test', role: 'EDITOR', password: 'member-pass-1' });

        expect(res.status).toBe(201);
        expect(res.body.user).toMatchObject({
            email: 'dev@acme.test',
            role: 'EDITOR',
            workspaceId,
        });
    });

    it('blocks VIEWER and EDITOR with 403', async () => {
        const { token } = await registerOwner();
        const viewerToken = await addMember(token, 'viewer@acme.test', 'VIEWER');
        const editorToken = await addMember(token, 'editor@acme.test', 'EDITOR');
        const body = { email: 'sneaky@acme.test', role: 'ADMIN', password: 'member-pass-1' };

        const asViewer = await request(app)
            .post('/api/members')
            .set('Authorization', `Bearer ${viewerToken}`)
            .send(body);
        const asEditor = await request(app)
            .post('/api/members')
            .set('Authorization', `Bearer ${editorToken}`)
            .send(body);

        expect(asViewer.status).toBe(403);
        expect(asViewer.body.error.code).toBe('FORBIDDEN');
        expect(asEditor.status).toBe(403);
        expect(await prisma.user.count({ where: { email: 'sneaky@acme.test' } })).toBe(0);
    });
});
