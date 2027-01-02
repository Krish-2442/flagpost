import { useInfiniteQuery } from '@tanstack/react-query';

import { listAuditEvents } from '../api/client.ts';
import type { AuditEvent } from '../api/client.ts';
import { describeSnapshot } from '../lib/flagDraft.ts';
import { secondaryButtonClass } from '../lib/styles.ts';

interface AuditTableProps {
    flagKey: string;
    environmentId: string;
    currentVersion: number;
    canRestore: boolean;
    restoreDisabled: boolean;
    onRestore: (auditEventId: string) => void;
}

function describeAction(event: AuditEvent, events: AuditEvent[]): string {
    switch (event.action) {
        case 'CREATE':
            return 'Created';
        case 'UPDATE':
            return 'Updated';
        case 'KILL':
            return 'Killed';
        case 'ROLLBACK': {
            const source = events.find((candidate) => candidate.id === event.restoredFromId);
            return source ? `Restored version ${source.toVersion}` : 'Restored an older version';
        }
    }
}

function AuditTable({
    flagKey,
    environmentId,
    currentVersion,
    canRestore,
    restoreDisabled,
    onRestore,
}: AuditTableProps) {
    const audit = useInfiniteQuery({
        queryKey: ['audit', environmentId, flagKey],
        queryFn: ({ pageParam }) => listAuditEvents(flagKey, environmentId, pageParam),
        initialPageParam: null as string | null,
        getNextPageParam: (page) => page.nextCursor,
    });
    const events = audit.data?.pages.flatMap((page) => page.events) ?? [];

    return (
        <section className="mt-8">
            <h2 className="text-lg font-semibold tracking-tight">History</h2>
            {canRestore && (
                <p className="mt-1 text-xs text-muted">
                    Restore immediately saves an earlier version's settings as a new version without
                    rewriting history.
                </p>
            )}
            {audit.isPending && (
                <p role="status" className="mt-3 text-sm text-muted">
                    Loading history...
                </p>
            )}
            {audit.error && (
                <p role="alert" className="mt-3 text-sm text-danger-text">
                    {audit.error.message}
                </p>
            )}
            {events.length > 0 && (
                <div className="relative mt-3 overflow-x-auto rounded-lg border border-border bg-surface">
                    <table className="w-full text-left text-sm">
                        <thead className="border-b border-border text-xs text-muted">
                            <tr>
                                <th scope="col" className="px-4 py-2.5 font-medium">
                                    Version
                                </th>
                                <th scope="col" className="px-4 py-2.5 font-medium">
                                    Change
                                </th>
                                <th scope="col" className="px-4 py-2.5 font-medium">
                                    Result
                                </th>
                                <th scope="col" className="px-4 py-2.5 font-medium">
                                    By
                                </th>
                                {canRestore && (
                                    <th scope="col" className="px-4 py-2.5">
                                        <span className="sr-only">Restore</span>
                                    </th>
                                )}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                            {events.map((event) => (
                                <tr key={event.id}>
                                    <td className="px-4 py-3 font-mono">{event.toVersion}</td>
                                    <td className="px-4 py-3 whitespace-nowrap">
                                        {describeAction(event, events)}
                                        <span className="block text-xs text-muted">
                                            {new Date(event.createdAt).toLocaleString()}
                                        </span>
                                    </td>
                                    <td className="px-4 py-3 whitespace-nowrap">
                                        {describeSnapshot(event.after)}
                                    </td>
                                    <td className="px-4 py-3 text-text-secondary">
                                        {event.actorEmail ?? 'Deleted user'}
                                    </td>
                                    {canRestore && (
                                        <td className="px-4 py-3 text-right">
                                            {event.toVersion !== currentVersion && (
                                                <button
                                                    type="button"
                                                    aria-label={`Restore version ${event.toVersion}`}
                                                    disabled={restoreDisabled}
                                                    onClick={() => onRestore(event.id)}
                                                    className={secondaryButtonClass}
                                                >
                                                    Restore
                                                </button>
                                            )}
                                        </td>
                                    )}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            {audit.hasNextPage && (
                <button
                    type="button"
                    disabled={audit.isFetchingNextPage}
                    onClick={() => void audit.fetchNextPage()}
                    className={`${secondaryButtonClass} mt-3`}
                >
                    Load older changes
                </button>
            )}
        </section>
    );
}

export default AuditTable;
