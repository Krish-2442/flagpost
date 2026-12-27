import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { FormEvent } from 'react';

import { createSdkKey, listSdkKeys, revokeSdkKey } from '../api/client.ts';
import type { SdkKey, SdkKeyKind } from '../api/client.ts';
import { inputClass, secondaryButtonClass } from '../lib/styles.ts';

interface SdkKeysPanelProps {
    environmentId: string;
    environmentKey: string;
}

function SdkKeysPanel({ environmentId, environmentKey }: SdkKeysPanelProps) {
    const queryClient = useQueryClient();
    const [kind, setKind] = useState<SdkKeyKind>('SERVER');
    const [name, setName] = useState('');
    const queryKey = ['sdk-keys', environmentId];
    const keys = useQuery({ queryKey, queryFn: () => listSdkKeys(environmentId) });

    const create = useMutation({
        mutationFn: () => createSdkKey(environmentId, { kind, name: name.trim() }),
        onSuccess: () => {
            setName('');
            void queryClient.invalidateQueries({ queryKey });
        },
    });
    const revoke = useMutation({
        mutationFn: revokeSdkKey,
        onSuccess: () => void queryClient.invalidateQueries({ queryKey }),
    });
    const error = keys.error ?? create.error ?? revoke.error;

    function handleSubmit(event: FormEvent) {
        event.preventDefault();
        create.mutate();
    }

    function handleRevoke(key: SdkKey) {
        if (window.confirm(`Revoke "${key.name}"? Apps using it stop getting updates.`)) {
            revoke.mutate(key.id);
        }
    }

    return (
        <section className="mt-8">
            <h2 className="text-lg font-semibold tracking-tight">SDK keys for {environmentKey}</h2>
            <p className="mt-1 text-sm text-text-secondary">
                Server keys read full rules. Client keys only get results for one user.
            </p>
            <div className="mt-3 rounded-lg border border-border bg-surface">
                <ul className="divide-y divide-border text-sm">
                    {keys.data?.map((key) => (
                        <li
                            key={key.id}
                            className="flex items-center justify-between gap-4 px-4 py-3"
                        >
                            <span className="min-w-0">
                                <span className="font-medium wrap-anywhere">{key.name}</span>
                                <span className="block text-xs text-muted">
                                    {key.kind.toLowerCase()} key{' '}
                                    <span className="font-mono">{key.prefix}</span>
                                </span>
                            </span>
                            {key.revokedAt ? (
                                <span className="text-muted">Revoked</span>
                            ) : (
                                <button
                                    type="button"
                                    aria-label={`Revoke ${key.name}`}
                                    disabled={revoke.isPending}
                                    onClick={() => handleRevoke(key)}
                                    className="text-danger-text hover:underline disabled:opacity-50"
                                >
                                    Revoke
                                </button>
                            )}
                        </li>
                    ))}
                </ul>
                <form
                    onSubmit={handleSubmit}
                    className="flex flex-wrap items-center gap-2 border-t border-border p-4"
                >
                    <input
                        required
                        maxLength={60}
                        aria-label="Key name"
                        placeholder="Key name"
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        className={`${inputClass} min-w-0 flex-1 basis-40`}
                    />
                    <select
                        aria-label="Key type"
                        value={kind}
                        onChange={(event) => setKind(event.target.value as SdkKeyKind)}
                        className={inputClass}
                    >
                        <option value="SERVER">Server</option>
                        <option value="CLIENT">Client</option>
                    </select>
                    <button
                        type="submit"
                        disabled={create.isPending}
                        className={secondaryButtonClass}
                    >
                        Create key
                    </button>
                </form>
                {create.data && (
                    <div role="status" className="border-t border-border p-4 text-sm">
                        <p className="font-medium">Copy this key now. It is shown only once.</p>
                        <code className="mt-1 block font-mono break-all select-all">
                            {create.data.plaintext}
                        </code>
                    </div>
                )}
            </div>
            {error && (
                <p role="alert" className="mt-3 text-sm text-danger-text">
                    {error.message}
                </p>
            )}
        </section>
    );
}

export default SdkKeysPanel;
