import type { Response } from 'express';

import { AppError } from './app-error.js';

const MAX_STREAMS_PER_ENVIRONMENT = 100;
const PING_INTERVAL_MS = 25_000;
const RETRY_MS = 5_000;

const streams = new Map<string, Set<Response>>();

export function subscribe(environmentId: string, res: Response): void {
    // The client can leave during auth; 'close' has then already fired and would never free the slot.
    if (res.destroyed) {
        return;
    }

    const subscribers = streams.get(environmentId) ?? new Set<Response>();
    if (subscribers.size >= MAX_STREAMS_PER_ENVIRONMENT) {
        throw new AppError(
            503,
            'STREAM_LIMIT_REACHED',
            'Too many open streams for this environment',
        );
    }

    subscribers.add(res);
    streams.set(environmentId, subscribers);

    res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        'X-Accel-Buffering': 'no',
    });
    res.write(`retry: ${RETRY_MS}\n\n`);

    // Proxies drop idle connections, so each stream sends a comment line as a heartbeat.
    const ping = setInterval(() => res.write(': ping\n\n'), PING_INTERVAL_MS);

    res.on('close', () => {
        clearInterval(ping);
        subscribers.delete(res);
        if (subscribers.size === 0 && streams.get(environmentId) === subscribers) {
            streams.delete(environmentId);
        }
    });
}

export function sendVersion(res: Response, version: number): void {
    res.write(`id: ${version}\nevent: version\ndata: ${JSON.stringify({ version })}\n\n`);
}

export function broadcast(environmentId: string, version: number): void {
    for (const res of streams.get(environmentId) ?? []) {
        sendVersion(res, version);
    }
}

export function closeAll(): void {
    for (const subscribers of streams.values()) {
        for (const res of subscribers) {
            res.end();
        }
    }
}
