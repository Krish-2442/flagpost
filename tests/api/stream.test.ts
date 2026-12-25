import { once } from 'node:events';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { Response as ExpressResponse } from 'express';
import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { consumeStreamTicket, issueStreamTicket } from '../../src/lib/stream-tickets.js';
import { streamVersions } from '../../src/modules/environments/environments.service.js';
import {
    createFlag,
    createWorkspace,
    putConfig,
    startServer,
    stopServer,
} from '../helpers/live-api.js';
import type { LiveWorkspace } from '../helpers/live-api.js';
import { disconnectDatabase, resetDatabase } from '../helpers/test-db.js';

let server: Server;
let baseUrl: string;
let ws: LiveWorkspace;

interface OpenStream {
    status: number;
    contentType: string | null;
    nextVersion: () => Promise<number>;
    close: () => void;
}

const opened: OpenStream[] = [];

async function openStream(path: string, bearer?: string): Promise<OpenStream> {
    const abort = new AbortController();
    const response = await fetch(`${baseUrl}${path}`, {
        headers: bearer ? { Authorization: `Bearer ${bearer}` } : {},
        signal: abort.signal,
    });
    if (!response.body) {
        throw new Error('Expected a response body');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    async function nextVersion(): Promise<number> {
        let match = /data: \{"version":(\d+)\}\n\n/.exec(buffer);
        while (!match) {
            const chunk = await reader.read();
            if (chunk.done) {
                throw new Error('Stream ended early');
            }
            buffer += decoder.decode(chunk.value, { stream: true });
            match = /data: \{"version":(\d+)\}\n\n/.exec(buffer);
        }
        buffer = buffer.slice(match.index + match[0].length);
        return Number(match[1]);
    }

    const stream: OpenStream = {
        status: response.status,
        contentType: response.headers.get('content-type'),
        nextVersion,
        close: () => abort.abort(),
    };
    opened.push(stream);
    return stream;
}

async function requestTicket(environmentId: string, token = ws.token): Promise<request.Response> {
    return request(baseUrl)
        .post('/api/stream-tickets')
        .set('Authorization', `Bearer ${token}`)
        .send({ environmentId });
}

beforeEach(async () => {
    await resetDatabase();
    ({ server, baseUrl } = await startServer());
    ws = await createWorkspace(baseUrl, 'owner@acme.test');
});

afterEach(async () => {
    vi.useRealTimers();
    for (const stream of opened.splice(0)) {
        stream.close();
    }
    await stopServer(server);
});

afterAll(disconnectDatabase);

describe('version streams', () => {
    it('sends the current version on connect and a new one after each write', async () => {
        await createFlag(baseUrl, ws, 'new-checkout');
        const { body } = await requestTicket(ws.devEnvId);
        expect(body.expiresIn).toBe(60);

        const dashboard = await openStream(
            `/api/environments/${ws.devEnvId}/stream?ticket=${body.ticket}`,
        );
        const sdk = await openStream('/sdk/v1/stream', ws.serverKey);
        expect(dashboard.contentType).toContain('text/event-stream');
        const initial = await dashboard.nextVersion();
        expect(await sdk.nextVersion()).toBe(initial);

        const updated = await putConfig(baseUrl, ws, 'new-checkout', 1, {
            enabled: true,
            rolloutBps: 5000,
        });
        expect(updated.body.configVersion).toBe(initial + 1);
        expect(await dashboard.nextVersion()).toBe(initial + 1);
        expect(await sdk.nextVersion()).toBe(initial + 1);

        await createFlag(baseUrl, ws, 'dark-mode');
        expect(await dashboard.nextVersion()).toBe(initial + 2);
        expect(await sdk.nextVersion()).toBe(initial + 2);
    });

    it('stays silent for rejected writes and for other environments', async () => {
        await createFlag(baseUrl, ws, 'new-checkout');
        const { body } = await requestTicket(ws.prodEnvId);
        const production = await openStream(
            `/api/environments/${ws.prodEnvId}/stream?ticket=${body.ticket}`,
        );
        const development = await openStream('/sdk/v1/stream', ws.serverKey);
        const productionVersion = await production.nextVersion();
        const developmentVersion = await development.nextVersion();

        const on = { enabled: true, rolloutBps: 10_000 };
        expect((await putConfig(baseUrl, ws, 'new-checkout', 9, on)).status).toBe(412);
        expect((await putConfig(baseUrl, ws, 'new-checkout', 1, on)).status).toBe(200);
        await createFlag(baseUrl, ws, 'dark-mode');

        expect(await development.nextVersion()).toBe(developmentVersion + 1);
        expect(await development.nextVersion()).toBe(developmentVersion + 2);
        // The development PUT above must not show up here; the next event is the flag creation.
        expect(await production.nextVersion()).toBe(productionVersion + 1);
    });

    it('rejects the 101st stream and frees the slot when one closes', async () => {
        const streams = await Promise.all(
            Array.from({ length: 100 }, () => openStream('/sdk/v1/stream', ws.serverKey)),
        );
        expect(streams.every((stream) => stream.status === 200)).toBe(true);

        const rejected = await request(baseUrl)
            .get('/sdk/v1/stream')
            .set('Authorization', `Bearer ${ws.serverKey}`);
        expect(rejected.status).toBe(503);
        expect(rejected.body.error.code).toBe('STREAM_LIMIT_REACHED');

        streams[0]?.close();
        await vi.waitFor(async () => {
            const retried = await openStream('/sdk/v1/stream', ws.serverKey);
            expect(retried.status).toBe(200);
        });
    });

    it('does not keep a slot for clients that left before the stream opened', async () => {
        let finished = 0;
        // Opens the stream only after the client is gone, like a disconnect during key lookup.
        const lateServer = createServer((_req, res) => {
            res.once('close', () => {
                void streamVersions(ws.devEnvId, res as ExpressResponse).then(() => {
                    finished += 1;
                });
            });
        });
        await new Promise<void>((resolve) => lateServer.listen(0, resolve));
        const { port } = lateServer.address() as AddressInfo;

        for (let i = 0; i < 100; i++) {
            const abort = new AbortController();
            const received = once(lateServer, 'request');
            const pending = fetch(`http://127.0.0.1:${port}`, { signal: abort.signal });
            await received;
            abort.abort();
            await expect(pending).rejects.toThrow();
        }
        await vi.waitFor(() => expect(finished).toBe(100), { timeout: 5_000 });
        await stopServer(lateServer);

        expect((await openStream('/sdk/v1/stream', ws.serverKey)).status).toBe(200);
    });

    it('refuses CLIENT keys', async () => {
        const res = await request(baseUrl)
            .get('/sdk/v1/stream')
            .set('Authorization', `Bearer ${ws.clientKey}`);
        expect(res.status).toBe(403);
    });
});

describe('stream tickets', () => {
    it('works once and only for its own environment', async () => {
        const first = await requestTicket(ws.devEnvId);
        const path = `/api/environments/${ws.devEnvId}/stream?ticket=${first.body.ticket}`;
        expect((await openStream(path)).status).toBe(200);

        const replayed = await request(baseUrl).get(path);
        expect(replayed.status).toBe(401);
        expect(replayed.body.error.code).toBe('INVALID_STREAM_TICKET');

        const second = await requestTicket(ws.devEnvId);
        const wrongEnv = await request(baseUrl).get(
            `/api/environments/${ws.prodEnvId}/stream?ticket=${second.body.ticket}`,
        );
        expect(wrongEnv.status).toBe(401);
    });

    it('is not issued for an environment of another workspace', async () => {
        const other = await createWorkspace(baseUrl, 'owner@other.test');
        const res = await requestTicket(ws.devEnvId, other.token);
        expect(res.status).toBe(404);
    });

    it('expires after 60 seconds', () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        const valid = issueStreamTicket('user-1', ws.devEnvId);
        const expired = issueStreamTicket('user-1', ws.devEnvId);

        vi.advanceTimersByTime(59_999);
        expect(consumeStreamTicket(valid)?.environmentId).toBe(ws.devEnvId);
        vi.advanceTimersByTime(1);
        expect(consumeStreamTicket(expired)).toBeNull();
    });
});
