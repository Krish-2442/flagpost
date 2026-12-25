import request from 'supertest';
import { afterAll, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { prisma } from '../../src/lib/prisma-client.js';

const app = createApp();

afterAll(async () => {
    await prisma.$disconnect();
});

describe('GET /health', () => {
    it('returns ok without hashing an automatic ETag', async () => {
        const res = await request(app).get('/health');

        expect(res.status).toBe(200);
        expect(res.body).toEqual({ status: 'ok' });
        expect(res.headers.etag).toBeUndefined();
        expect(res.headers['x-powered-by']).toBeUndefined();
    });

    it('allows the configured origin and exposes ETag', async () => {
        const res = await request(app).get('/health').set('Origin', 'http://localhost:5174');

        expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5174');
        expect(res.headers['access-control-expose-headers']).toBe('ETag');
        expect(res.headers['access-control-allow-credentials']).toBeUndefined();
    });

    it('does not grant CORS to unknown origins', async () => {
        const res = await request(app).get('/health').set('Origin', 'https://evil.example');

        expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('answers preflight with the conditional request headers', async () => {
        const res = await request(app)
            .options('/api/flags/x/envs/y')
            .set('Origin', 'http://localhost:5174')
            .set('Access-Control-Request-Method', 'PUT')
            .set('Access-Control-Request-Headers', 'if-match,authorization');

        expect(res.status).toBe(204);
        expect(res.headers['access-control-allow-headers']).toContain('If-Match');
    });
});

describe('GET /health database probe', () => {
    it('returns 503 when the database query fails', async () => {
        const spy = vi.spyOn(prisma, '$queryRaw').mockRejectedValueOnce(new Error('ECONNREFUSED'));

        const res = await request(app).get('/health');

        expect(spy).toHaveBeenCalledOnce();
        expect(res.status).toBe(503);
        expect(res.body.error.code).toBe('DATABASE_UNAVAILABLE');
        spy.mockRestore();
    });
});

describe('error handling', () => {
    it('returns a JSON 404 for unknown routes', async () => {
        const res = await request(app).get('/nope');

        expect(res.status).toBe(404);
        expect(res.body.error.code).toBe('NOT_FOUND');
    });

    it('returns 400 INVALID_JSON for a malformed body', async () => {
        const res = await request(app)
            .post('/nope')
            .set('Content-Type', 'application/json')
            .send('{"broken":');

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('INVALID_JSON');
    });

    it('returns 413 for a body over the 100kb limit', async () => {
        const res = await request(app)
            .post('/api/auth/login')
            .send({ email: 'a@acme.test', password: 'x'.repeat(101 * 1024) });

        expect(res.status).toBe(413);
        expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
    });

    it('returns 400 for a badly encoded URL parameter', async () => {
        const res = await request(app).delete('/api/sdk-keys/%E0%A4%A');

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('BAD_REQUEST');
    });
});
