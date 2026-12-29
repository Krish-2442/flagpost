import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';

import { getMe } from '../api/client.ts';
import FlagEditor from '../components/FlagEditor.tsx';

interface FlagPageProps {
    flagKey: string;
    serverReady: boolean;
    onBack: () => void;
}

function FlagPage({ flagKey, serverReady, onBack }: FlagPageProps) {
    const me = useQuery({ queryKey: ['me'], queryFn: getMe, enabled: serverReady });
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [editing, setEditing] = useState(false);

    const environments = me.data?.environments ?? [];
    const environment = environments.find((env) => env.id === selectedId) ?? environments[0];

    function confirmLeave(): boolean {
        return !editing || window.confirm('Discard your unsaved edits?');
    }

    function handleSelectEnvironment(environmentId: string) {
        if (environmentId !== environment?.id && confirmLeave()) {
            setEditing(false);
            setSelectedId(environmentId);
        }
    }

    return (
        <>
            {environment?.key === 'production' && (
                <div className="fixed inset-x-0 top-0 z-10 h-[3px] bg-warn" />
            )}
            <main className="mx-auto w-full max-w-5xl px-4 py-8">
                <button
                    type="button"
                    onClick={() => {
                        if (confirmLeave()) {
                            onBack();
                        }
                    }}
                    className="flex items-center gap-1.5 text-sm text-accent-text hover:underline"
                >
                    <ArrowLeft aria-hidden="true" className="size-4" />
                    All flags
                </button>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
                    <h1 className="min-w-0 font-mono text-2xl font-semibold tracking-tight wrap-anywhere">
                        {flagKey}
                    </h1>
                    <div role="group" aria-label="Environment" className="flex gap-1">
                        {environments.map((env) => (
                            <button
                                key={env.id}
                                type="button"
                                aria-pressed={env.id === environment?.id}
                                onClick={() => handleSelectEnvironment(env.id)}
                                className={`rounded-md border px-3 py-1.5 text-sm ${
                                    env.id === environment?.id
                                        ? 'border-accent font-medium text-accent-text'
                                        : 'border-border-input text-text-secondary hover:border-border-input-hover'
                                }`}
                            >
                                {env.key}
                            </button>
                        ))}
                    </div>
                </div>
                {me.isPending && (
                    <p role="status" className="mt-6 text-sm text-muted">
                        Loading flag...
                    </p>
                )}
                {me.error && (
                    <p role="alert" className="mt-6 text-sm text-danger-text">
                        {me.error.message}
                    </p>
                )}
                {me.data && environment && (
                    <FlagEditor
                        key={environment.id}
                        flagKey={flagKey}
                        environment={environment}
                        role={me.data.user.role}
                        onEditingChange={setEditing}
                    />
                )}
            </main>
        </>
    );
}

export default FlagPage;
