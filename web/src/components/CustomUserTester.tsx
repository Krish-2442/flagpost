import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { FormEvent } from 'react';

import { createSdkKey, evaluateWithClientKey } from '../api/client.ts';
import type { AttributeValue, FlagSnapshot, UserContext } from '../../../shared/flag-types.ts';
import { inputClass, primaryButtonClass, secondaryButtonClass } from '../lib/styles.ts';
import ConnectSnippet from './ConnectSnippet.tsx';
import ExplainPanel from './ExplainPanel.tsx';

interface CustomUserTesterProps {
    flagKey: string;
    environmentId: string;
    snapshot: FlagSnapshot | undefined;
    initialClientKey: string;
    canCreateKey: boolean;
}

function parseAttributes(text: string): Record<string, AttributeValue> | null {
    try {
        const parsed: unknown = JSON.parse(text.trim() || '{}');
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
            return null;
        }
        return parsed as Record<string, AttributeValue>;
    } catch {
        return null;
    }
}

function CustomUserTester({
    flagKey,
    environmentId,
    snapshot,
    initialClientKey,
    canCreateKey,
}: CustomUserTesterProps) {
    const queryClient = useQueryClient();
    const [clientKey, setClientKey] = useState(initialClientKey);
    const [userKey, setUserKey] = useState('priya');
    const [attributesText, setAttributesText] = useState('{ "email": "priya@acme.test" }');
    const [attributesInvalid, setAttributesInvalid] = useState(false);

    const createKey = useMutation({
        mutationFn: () => createSdkKey(environmentId, { kind: 'CLIENT', name: 'Dashboard tester' }),
        onSuccess: (created) => {
            setClientKey(created.plaintext);
            void queryClient.invalidateQueries({ queryKey: ['sdk-keys', environmentId] });
        },
    });
    const evaluate = useMutation({
        mutationFn: async (user: UserContext) => {
            const evaluation = await evaluateWithClientKey(clientKey.trim(), flagKey, user);
            // Later saves must not change the explanation of an earlier result.
            return { user, evaluation, snapshot };
        },
    });
    const error = evaluate.error ?? createKey.error;
    const snippetUser = {
        key: userKey.trim() || 'priya',
        attributes: parseAttributes(attributesText) ?? {},
    };

    function clearErrors() {
        setAttributesInvalid(false);
        if (evaluate.isError) {
            evaluate.reset();
        }
        if (createKey.isError) {
            createKey.reset();
        }
    }

    function handleSubmit(event: FormEvent) {
        event.preventDefault();
        clearErrors();
        const attributes = parseAttributes(attributesText);
        if (!attributes) {
            setAttributesInvalid(true);
            return;
        }
        evaluate.mutate({ key: userKey.trim(), attributes });
    }

    return (
        <section className="mt-8">
            <h2 className="text-lg font-semibold tracking-tight">Test a user</h2>
            <p className="mt-1 text-sm text-text-secondary">
                Sends a real <code className="font-mono">POST /sdk/v1/evaluate</code> with a browser
                client key: you get decisions for the saved config, never the rules.
            </p>
            <div className="mt-3 grid gap-6 rounded-lg border border-border bg-surface p-4 lg:grid-cols-2">
                <form onSubmit={handleSubmit} className="space-y-4 text-sm">
                    <label className="block font-medium">
                        User key
                        <input
                            required
                            value={userKey}
                            onChange={(event) => {
                                setUserKey(event.target.value);
                                clearErrors();
                            }}
                            className={`${inputClass} mt-1 block w-full font-mono font-normal`}
                        />
                    </label>
                    <label className="block font-medium">
                        Attributes (JSON)
                        <textarea
                            rows={3}
                            spellCheck={false}
                            value={attributesText}
                            aria-invalid={attributesInvalid}
                            aria-describedby={attributesInvalid ? 'attributes-error' : undefined}
                            onChange={(event) => {
                                setAttributesText(event.target.value);
                                clearErrors();
                            }}
                            className={`${inputClass} mt-1 block w-full font-mono font-normal ${attributesInvalid ? 'border-danger-text' : ''}`}
                        />
                    </label>
                    {attributesInvalid && (
                        <p id="attributes-error" role="alert" className="text-danger-text">
                            Enter a JSON object, for example {'{ "plan": "pro" }'}.
                        </p>
                    )}
                    <label className="block font-medium">
                        Client key for this environment
                        <input
                            required
                            spellCheck={false}
                            autoComplete="off"
                            placeholder="fp_cli_..."
                            value={clientKey}
                            onChange={(event) => {
                                setClientKey(event.target.value);
                                clearErrors();
                            }}
                            className={`${inputClass} mt-1 block w-full font-mono font-normal`}
                        />
                    </label>
                    <div className="flex flex-wrap gap-2">
                        <button
                            type="submit"
                            disabled={evaluate.isPending}
                            className={primaryButtonClass}
                        >
                            Test user
                        </button>
                        {canCreateKey && !clientKey && (
                            <button
                                type="button"
                                disabled={createKey.isPending}
                                onClick={() => createKey.mutate()}
                                className={secondaryButtonClass}
                            >
                                Create a client key
                            </button>
                        )}
                    </div>
                    {error && (
                        <p role="alert" className="text-danger-text">
                            {error.message}
                        </p>
                    )}
                </form>
                <div aria-live="polite">
                    {evaluate.data ? (
                        <ExplainPanel
                            user={evaluate.data.user}
                            evaluation={evaluate.data.evaluation}
                            snapshot={evaluate.data.snapshot}
                        />
                    ) : (
                        <p className="text-sm text-muted">The result and its reason appear here.</p>
                    )}
                </div>
            </div>
            <ConnectSnippet flagKey={flagKey} user={snippetUser} clientKey={clientKey.trim()} />
        </section>
    );
}

export default CustomUserTester;
