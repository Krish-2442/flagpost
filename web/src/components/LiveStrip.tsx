import type { CachedConfig, StreamStatus } from '../hooks/useEnvironmentStream.ts';

const STATUS_LABELS: Record<StreamStatus, string> = {
    connecting: 'Connecting',
    live: 'Live',
    reconnecting: 'Reconnecting',
};

interface LiveStripProps {
    status: StreamStatus;
    cached: CachedConfig;
    checking: boolean;
    onCheck: () => void;
}

function LiveStrip({ status, cached, checking, onCheck }: LiveStripProps) {
    const result = cached.lastStatus === 304 ? '304 not modified' : '200 new config';

    return (
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-lg border border-border bg-surface px-4 py-2.5 text-sm">
            <span
                role="status"
                className={status === 'live' ? 'font-medium text-accent-text' : 'text-muted'}
            >
                {STATUS_LABELS[status]}
            </span>
            <span className="text-text-secondary">
                Config version <span className="font-mono text-text">{cached.config.version}</span>
            </span>
            <span className="text-text-secondary">
                Last check{' '}
                <span className="font-mono text-text">
                    {new Date(cached.checkedAt).toLocaleTimeString()}, {result}
                </span>
            </span>
            <button
                type="button"
                disabled={checking}
                onClick={onCheck}
                className="text-accent-text hover:underline disabled:opacity-50 sm:ml-auto"
            >
                Check now
            </button>
            <p className="w-full text-xs text-muted">
                Config version covers this environment and drives live updates and 304 caching. Each
                flag also has its own version, which protects saves with If-Match.
            </p>
        </div>
    );
}

export default LiveStrip;
