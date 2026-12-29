import { setTimeout as sleep } from 'node:timers/promises';

import { evaluateFlag } from '../shared/evaluate.js';
import type { Evaluation, FlagSnapshot, UserContext } from '../shared/flag-types.js';

const CONFIG_TIMEOUT_MS = 10_000;

export interface FlagpostClientOptions {
    baseUrl: string;
    sdkKey: string;
    pollIntervalMs?: number;
    minBackoffMs?: number;
    maxBackoffMs?: number;
    onError?: (error: unknown) => void;
}

interface ConfigPayload {
    version: number;
    flags: Record<string, FlagSnapshot>;
}

function parseVersionFrame(frame: string): number | null {
    const lines = frame.split('\n');
    const data = lines.find((line) => line.startsWith('data: '));
    if (!lines.includes('event: version') || !data) {
        return null;
    }

    const payload = JSON.parse(data.slice('data: '.length)) as { version: number };
    return payload.version;
}

export class FlagpostClient {
    private readonly baseUrl: string;
    private readonly headers: Record<string, string>;
    private readonly pollIntervalMs: number;
    private readonly minBackoffMs: number;
    private readonly maxBackoffMs: number;
    private readonly onError: (error: unknown) => void;
    private readonly abort = new AbortController();
    private config: ConfigPayload | null = null;
    private etag: string | null = null;
    private failures = 0;
    private pollTimer: NodeJS.Timeout | undefined;

    constructor(options: FlagpostClientOptions) {
        this.baseUrl = options.baseUrl.replace(/\/+$/, '');
        this.headers = { Authorization: `Bearer ${options.sdkKey}` };
        this.pollIntervalMs = options.pollIntervalMs ?? 30_000;
        this.minBackoffMs = options.minBackoffMs ?? 1_000;
        this.maxBackoffMs = options.maxBackoffMs ?? 30_000;
        this.onError = options.onError ?? (() => undefined);
    }

    /** Resolves after the first fetch attempt, even a failed one; retries go on in the background. */
    async start(): Promise<void> {
        await this.poll();
        if (this.abort.signal.aborted) {
            return;
        }

        // Polling continues beside the stream to cover connections that die without an error.
        this.pollTimer = setInterval(() => void this.poll(), this.pollIntervalMs);
        void this.runStream();
    }

    close(): void {
        clearInterval(this.pollTimer);
        this.abort.abort();
    }

    evaluate(flagKey: string, context: UserContext): Evaluation {
        const flags = this.config?.flags ?? {};
        // hasOwn keeps keys like "constructor" from resolving to Object.prototype members.
        const snapshot = Object.hasOwn(flags, flagKey) ? flags[flagKey] : undefined;
        return evaluateFlag(snapshot, flagKey, context);
    }

    isEnabled(flagKey: string, context: UserContext): boolean {
        return this.evaluate(flagKey, context).enabled;
    }

    private async refresh(): Promise<void> {
        const headers = this.etag ? { ...this.headers, 'If-None-Match': this.etag } : this.headers;
        const response = await fetch(`${this.baseUrl}/sdk/v1/config`, {
            headers,
            signal: AbortSignal.any([this.abort.signal, AbortSignal.timeout(CONFIG_TIMEOUT_MS)]),
        });

        if (response.status === 304) {
            return;
        }
        if (!response.ok) {
            await response.body?.cancel();
            throw new Error(`Flagpost config request failed with status ${response.status}`);
        }

        const payload = (await response.json()) as ConfigPayload;
        // A poll and a stream event can overlap, so a slow older response must not win.
        if (!this.config || payload.version >= this.config.version) {
            this.config = payload;
            this.etag = response.headers.get('etag');
        }
    }

    private async poll(): Promise<void> {
        try {
            await this.refresh();
        } catch (err) {
            this.reportError(err);
        }
    }

    private async runStream(): Promise<void> {
        while (!this.abort.signal.aborted) {
            try {
                await this.readStream();
            } catch (err) {
                this.reportError(err);
            }

            const delay = Math.min(this.minBackoffMs * 2 ** this.failures, this.maxBackoffMs);
            this.failures += 1;
            // Only close() rejects this sleep, and the loop condition then stops the loop.
            await sleep(delay, undefined, { signal: this.abort.signal }).catch(() => undefined);
        }
    }

    private async readStream(): Promise<void> {
        const response = await fetch(`${this.baseUrl}/sdk/v1/stream`, {
            headers: this.headers,
            signal: this.abort.signal,
        });
        if (!response.ok || !response.body) {
            await response.body?.cancel();
            throw new Error(`Flagpost stream request failed with status ${response.status}`);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        try {
            let chunk = await reader.read();
            while (!chunk.done) {
                buffer += decoder.decode(chunk.value, { stream: true });
                const frames = buffer.split('\n\n');
                buffer = frames.pop() ?? '';

                for (const frame of frames) {
                    await this.handleFrame(frame);
                }
                chunk = await reader.read();
            }
        } finally {
            // The stream is already done or broken, and runStream reconnects either way.
            await reader.cancel().catch(() => undefined);
        }
    }

    private async handleFrame(frame: string): Promise<void> {
        const version = parseVersionFrame(frame);
        if (version === null) {
            return;
        }

        if (!this.config || version > this.config.version) {
            await this.refresh();
        }
        // Reset here and not on connect, so a stream whose refetch keeps failing still backs off.
        this.failures = 0;
    }

    private reportError(error: unknown): void {
        if (!this.abort.signal.aborted) {
            this.onError(error);
        }
    }
}
