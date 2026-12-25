import { LoaderCircle, TriangleAlert } from 'lucide-react';

import type { ServerStatus } from '../hooks/useServerWake.ts';

interface WakeBannerProps {
    status: ServerStatus;
    onRetry: () => void;
}

function WakeBanner({ status, onRetry }: WakeBannerProps) {
    if (status === 'checking' || status === 'ready') {
        return null;
    }

    const waking = status === 'waking';
    const Icon = waking ? LoaderCircle : TriangleAlert;

    return (
        <div
            role="status"
            className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-border bg-warn-soft px-4 py-2 text-sm text-text"
        >
            <Icon
                aria-hidden="true"
                className={`size-4 shrink-0 text-warn ${waking ? 'motion-safe:animate-spin' : ''}`}
            />
            {waking ? (
                <span>Waking up live server... This can take up to a minute.</span>
            ) : (
                <>
                    <span>The server did not respond.</span>
                    <button
                        type="button"
                        onClick={onRetry}
                        className="font-medium underline underline-offset-2"
                    >
                        Try again
                    </button>
                </>
            )}
        </div>
    );
}

export default WakeBanner;
