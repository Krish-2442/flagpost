import type { Server } from 'node:http';

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FlagpostClient } from '../../sdk/server-sdk.js';
import {
    createFlag,
    createWorkspace,
    putConfig,
    startServer,
    stopServer,
} from '../helpers/live-api.js';
import type { LiveWorkspace } from '../helpers/live-api.js';
import { disconnectDatabase, resetDatabase } from '../helpers/test-db.js';

const user = { key: 'user-001' };
const ON = { enabled: true, rolloutBps: 10_000 };
const OFF = { enabled: false, rolloutBps: 10_000 };

let server: Server;
let baseUrl: string;
let ws: LiveWorkspace;
let client: FlagpostClient;

function createClient(url: string, pollIntervalMs: number): FlagpostClient {
    return new FlagpostClient({
        baseUrl: url,
        sdkKey: ws.serverKey,
        pollIntervalMs,
        minBackoffMs: 20,
        maxBackoffMs: 100,
    });
}

beforeEach(async () => {
    await resetDatabase();
    ({ server, baseUrl } = await startServer());
    ws = await createWorkspace(baseUrl, 'owner@acme.test');
    await createFlag(baseUrl, ws, 'new-checkout');
});

afterEach(async () => {
    client.close();
    vi.restoreAllMocks();
    await stopServer(server);
});

afterAll(disconnectDatabase);

describe('FlagpostClient', () => {
    it('picks up a write through the stream without waiting for a poll', async () => {
        client = createClient(baseUrl, 60_000);
        await client.start();
        expect(client.evaluate('new-checkout', user).reason).toBe('FLAG_OFF');

        await putConfig(baseUrl, ws, 'new-checkout', 1, ON);
        await vi.waitFor(() => expect(client.isEnabled('new-checkout', user)).toBe(true));
    });

    it('keeps the last config while the API is down and reconnects when it returns', async () => {
        client = createClient(baseUrl, 60_000);
        await putConfig(baseUrl, ws, 'new-checkout', 1, ON);
        await client.start();
        expect(client.isEnabled('new-checkout', user)).toBe(true);

        await stopServer(server);
        await expect(fetch(`${baseUrl}/health`)).rejects.toThrow();
        expect(client.evaluate('new-checkout', user)).toMatchObject({
            enabled: true,
            reason: 'ROLLOUT_IN',
        });

        ({ server, baseUrl } = await startServer(Number(new URL(baseUrl).port)));
        await putConfig(baseUrl, ws, 'new-checkout', 2, OFF);
        await vi.waitFor(() => expect(client.isEnabled('new-checkout', user)).toBe(false), {
            timeout: 3_000,
        });
    });

    it('falls back to ETag polling when the stream is unavailable', async () => {
        const realFetch = globalThis.fetch;
        const configStatuses: number[] = [];
        vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
            if (String(input).endsWith('/sdk/v1/stream')) {
                throw new TypeError('stream blocked');
            }
            const response = await realFetch(input, init);
            configStatuses.push(response.status);
            return response;
        });

        client = createClient(baseUrl, 50);
        await client.start();
        await vi.waitFor(() => expect(configStatuses).toContain(304));

        await putConfig(baseUrl, ws, 'new-checkout', 1, ON);
        await vi.waitFor(() => expect(client.isEnabled('new-checkout', user)).toBe(true));
    });

    it('fails closed instead of throwing when no config was ever loaded', async () => {
        client = createClient('http://127.0.0.1:1', 60_000);
        await client.start();

        expect(client.evaluate('new-checkout', user).reason).toBe('FLAG_NOT_FOUND');
        expect(client.evaluate('constructor', user).reason).toBe('FLAG_NOT_FOUND');
    });
});
