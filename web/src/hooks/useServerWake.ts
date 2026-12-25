import { useEffect, useState } from 'react';

import { isServerUp } from '../api/client.ts';

export type ServerStatus = 'checking' | 'waking' | 'ready' | 'unreachable';

const POLL_INTERVAL_MS = 3_000;
const GIVE_UP_AFTER_MS = 90_000;
const SHOW_BANNER_AFTER_MS = 1_500;

export function useServerWake() {
    const [status, setStatus] = useState<ServerStatus>('checking');
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let cancelled = false;
        // A sleeping host holds the first request open, so a slow answer also counts as waking.
        const slowTimer = setTimeout(() => setStatus('waking'), SHOW_BANNER_AFTER_MS);

        async function pollHealth() {
            const deadline = Date.now() + GIVE_UP_AFTER_MS;

            while (!cancelled && Date.now() < deadline) {
                const up = await isServerUp();
                if (cancelled) {
                    return;
                }
                if (up) {
                    clearTimeout(slowTimer);
                    setStatus('ready');
                    return;
                }

                setStatus('waking');
                await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
            }

            if (!cancelled) {
                setStatus('unreachable');
            }
        }

        void pollHealth();

        return () => {
            cancelled = true;
            clearTimeout(slowTimer);
        };
    }, [attempt]);

    function retry() {
        setStatus('waking');
        setAttempt(attempt + 1);
    }

    return { status, retry };
}
