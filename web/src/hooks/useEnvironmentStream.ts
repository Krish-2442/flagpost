import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { createStreamTicket, send, streamUrl } from '../api/client.ts';
import type { EnvironmentConfig } from '../api/client.ts';

const FIRST_RETRY_MS = 1_000;
const MAX_RETRY_MS = 30_000;

export type StreamStatus = 'connecting' | 'live' | 'reconnecting';

export interface CachedConfig {
    config: EnvironmentConfig;
    etag: string | null;
    lastStatus: 200 | 304;
    checkedAt: number;
}

async function fetchConfig(
    environmentId: string,
    cached: CachedConfig | undefined,
): Promise<CachedConfig> {
    const response = await send(`/api/environments/${environmentId}/config`, {
        ifNoneMatch: cached?.etag ?? undefined,
    });
    if (response.status === 304 && cached) {
        return { ...cached, lastStatus: 304, checkedAt: Date.now() };
    }

    const config = (await response.json()) as EnvironmentConfig;
    return { config, etag: response.headers.get('ETag'), lastStatus: 200, checkedAt: Date.now() };
}

export function refreshEnvironment(queryClient: QueryClient, environmentId: string): void {
    void queryClient.invalidateQueries({ queryKey: ['env-config', environmentId] });
}

function refreshFlagQueries(queryClient: QueryClient, environmentId: string): void {
    void queryClient.invalidateQueries({ queryKey: ['flag-config', environmentId] });
    void queryClient.invalidateQueries({ queryKey: ['audit', environmentId] });
    void queryClient.invalidateQueries({ queryKey: ['flags'] });
}

export function useEnvironmentStream(environmentId: string) {
    const queryClient = useQueryClient();
    const [status, setStatus] = useState<StreamStatus>('connecting');
    const query = useQuery({
        queryKey: ['env-config', environmentId],
        queryFn: async () => {
            const cached = queryClient.getQueryData<CachedConfig>(['env-config', environmentId]);
            const next = await fetchConfig(environmentId, cached);
            // Every refresh goes through this query, so a new version must also reload the flag.
            if (cached && next.config.version !== cached.config.version) {
                refreshFlagQueries(queryClient, environmentId);
            }
            return next;
        },
        refetchOnWindowFocus: 'always',
    });
    const configLoaded = query.data !== undefined;

    useEffect(() => {
        // The first event carries the current version, so nothing saved before connecting is missed.
        if (!configLoaded) {
            return;
        }

        let source: EventSource | null = null;
        let retryTimer: number | undefined;
        let retryDelay = FIRST_RETRY_MS;
        let stopped = false;

        function reconnectLater() {
            // A ticket works once, so the browser's own reconnect would only get a 401.
            source?.close();
            if (stopped) {
                return;
            }
            setStatus('reconnecting');
            retryTimer = window.setTimeout(() => void connect(), retryDelay);
            retryDelay = Math.min(retryDelay * 2, MAX_RETRY_MS);
        }

        function handleVersion(event: MessageEvent<string>) {
            const { version } = JSON.parse(event.data) as { version: number };
            const cached = queryClient.getQueryData<CachedConfig>(['env-config', environmentId]);
            if (!cached || version > cached.config.version) {
                refreshEnvironment(queryClient, environmentId);
            }
        }

        async function connect() {
            let ticket: string;
            try {
                ticket = await createStreamTicket(environmentId);
            } catch {
                reconnectLater();
                return;
            }
            if (stopped) {
                return;
            }

            source = new EventSource(streamUrl(environmentId, ticket));
            source.addEventListener('open', () => {
                retryDelay = FIRST_RETRY_MS;
                setStatus('live');
            });
            source.addEventListener('version', handleVersion);
            source.addEventListener('error', reconnectLater);
        }

        void connect();
        return () => {
            stopped = true;
            window.clearTimeout(retryTimer);
            source?.close();
        };
    }, [configLoaded, environmentId, queryClient]);

    return { status, query };
}
