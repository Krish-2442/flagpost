import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import request from 'supertest';
import { expect } from 'vitest';

import { createApp } from '../../src/app.js';

export interface LiveWorkspace {
    token: string;
    devEnvId: string;
    prodEnvId: string;
    serverKey: string;
    clientKey: string;
}

export async function startServer(port = 0): Promise<{ server: Server; baseUrl: string }> {
    const server = createApp().listen(port);
    await new Promise<void>((resolve, reject) => {
        server.once('listening', resolve);
        server.once('error', reject);
    });
    const address = server.address() as AddressInfo;
    return { server, baseUrl: `http://127.0.0.1:${address.port}` };
}

export async function stopServer(server: Server): Promise<void> {
    await new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
    });
}

let ipCounter = 0;

export async function createWorkspace(baseUrl: string, email: string): Promise<LiveWorkspace> {
    ipCounter += 1;
    const registered = await request(baseUrl)
        .post('/api/auth/register')
        .set('X-Forwarded-For', `198.51.100.${ipCounter}`)
        .send({ workspaceName: 'Acme', email, password: 'correct-horse-1' });
    expect(registered.status).toBe(201);

    const token: string = registered.body.token;
    const me = await request(baseUrl).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    const envs: { id: string; key: string }[] = me.body.environments;
    const devEnvId = envs.find((env) => env.key === 'development')?.id ?? '';
    const prodEnvId = envs.find((env) => env.key === 'production')?.id ?? '';

    const keys: string[] = [];
    for (const kind of ['SERVER', 'CLIENT']) {
        const res = await request(baseUrl)
            .post(`/api/environments/${devEnvId}/sdk-keys`)
            .set('Authorization', `Bearer ${token}`)
            .send({ kind, name: `${kind} key` });
        expect(res.status).toBe(201);
        keys.push(res.body.plaintext);
    }

    return {
        token,
        devEnvId,
        prodEnvId,
        serverKey: keys[0] ?? '',
        clientKey: keys[1] ?? '',
    };
}

export async function createFlag(baseUrl: string, ws: LiveWorkspace, key: string): Promise<void> {
    const res = await request(baseUrl)
        .post('/api/flags')
        .set('Authorization', `Bearer ${ws.token}`)
        .send({ key });
    expect(res.status).toBe(201);
}

export async function putConfig(
    baseUrl: string,
    ws: LiveWorkspace,
    flagKey: string,
    version: number,
    body: { enabled: boolean; rolloutBps: number },
): Promise<request.Response> {
    return request(baseUrl)
        .put(`/api/flags/${flagKey}/envs/${ws.devEnvId}`)
        .set('Authorization', `Bearer ${ws.token}`)
        .set('If-Match', `"${version}"`)
        .send({ ...body, rules: [] });
}
