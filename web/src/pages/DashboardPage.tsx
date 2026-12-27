import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';

import { getMe, listFlags } from '../api/client.ts';
import type { FlagEnvironment, FlagSummary, Me } from '../api/client.ts';
import CreateFlagForm from '../components/CreateFlagForm.tsx';

interface DashboardPageProps {
    serverReady: boolean;
    onOpenFlag: (flagKey: string) => void;
}

interface FlagTableProps {
    flags: FlagSummary[];
    environments: Me['environments'];
    onOpenFlag: (flagKey: string) => void;
}

function EnvironmentStatus({ config }: { config: FlagEnvironment | undefined }) {
    if (!config?.enabled) {
        return <span className="text-muted">Off</span>;
    }

    return (
        <span className="whitespace-nowrap">
            <span className="font-medium text-accent-text">On</span>
            <span className="ml-2 text-text-secondary">{config.rolloutBps / 100}%</span>
        </span>
    );
}

function FlagTable({ flags, environments, onOpenFlag }: FlagTableProps) {
    return (
        <div className="mt-6 overflow-x-auto rounded-lg border border-border bg-surface">
            <table className="w-full text-left text-sm">
                <thead className="border-b border-border text-xs text-muted">
                    <tr>
                        <th scope="col" className="min-w-36 px-4 py-2.5 font-medium">
                            Flag
                        </th>
                        {environments.map((env) => (
                            <th
                                key={env.id}
                                scope="col"
                                className="w-24 px-4 py-2.5 font-medium sm:w-36"
                            >
                                {env.key}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody className="divide-y divide-border">
                    {flags.map((flag) => (
                        <tr key={flag.key}>
                            <th scope="row" className="px-4 py-3 font-normal">
                                <button
                                    type="button"
                                    onClick={() => onOpenFlag(flag.key)}
                                    className="text-left font-mono font-medium wrap-anywhere text-accent-text hover:underline"
                                >
                                    {flag.key}
                                </button>
                                {flag.description && (
                                    <span className="mt-0.5 block text-text-secondary">
                                        {flag.description}
                                    </span>
                                )}
                            </th>
                            {environments.map((env) => (
                                <td key={env.id} className="px-4 py-3 align-top">
                                    <EnvironmentStatus
                                        config={flag.environments.find(
                                            (config) => config.environmentId === env.id,
                                        )}
                                    />
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function DashboardPage({ serverReady, onOpenFlag }: DashboardPageProps) {
    const [creating, setCreating] = useState(false);
    const me = useQuery({ queryKey: ['me'], queryFn: getMe, enabled: serverReady });
    const flags = useQuery({ queryKey: ['flags'], queryFn: listFlags, enabled: serverReady });

    const error = me.error ?? flags.error;
    if (error && (!me.data || !flags.data)) {
        return (
            <main className="mx-auto w-full max-w-5xl px-4 py-10">
                <p role="alert" className="text-sm text-danger-text">
                    {error.message}
                </p>
                <button
                    type="button"
                    onClick={() => {
                        void me.refetch();
                        void flags.refetch();
                    }}
                    className="mt-3 rounded-md border border-border-input px-3 py-2 text-sm font-medium hover:border-border-input-hover"
                >
                    Try again
                </button>
            </main>
        );
    }

    if (!me.data || !flags.data) {
        return (
            <main className="mx-auto w-full max-w-5xl px-4 py-10">
                <p role="status" className="text-sm text-muted">
                    Loading flags...
                </p>
            </main>
        );
    }

    const { user, workspace, environments } = me.data;
    const canEdit = user.role !== 'VIEWER';

    return (
        <main className="mx-auto w-full max-w-5xl px-4 py-10">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight">Flags</h1>
                    <p className="mt-1 text-sm break-all text-text-secondary">
                        {workspace.name}, signed in as {user.email} ({user.role.toLowerCase()})
                    </p>
                </div>
                {canEdit && !creating && (
                    <button
                        type="button"
                        onClick={() => setCreating(true)}
                        className="flex items-center gap-1.5 rounded-md bg-accent px-3 py-2 text-sm font-medium text-on-accent"
                    >
                        <Plus aria-hidden="true" className="size-4" />
                        New flag
                    </button>
                )}
            </div>

            {creating && <CreateFlagForm onClose={() => setCreating(false)} />}

            {flags.data.length === 0 ? (
                <div className="mt-6 rounded-lg border border-border bg-surface px-4 py-10 text-center">
                    <p className="font-medium">No flags yet</p>
                    <p className="mt-1 text-sm text-text-secondary">
                        {canEdit
                            ? 'Create a flag to start. It is off in every environment until you turn it on.'
                            : 'Flags appear here once an editor creates one.'}
                    </p>
                </div>
            ) : (
                <FlagTable flags={flags.data} environments={environments} onOpenFlag={onOpenFlag} />
            )}
        </main>
    );
}

export default DashboardPage;
