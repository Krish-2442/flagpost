import { Check, Copy } from 'lucide-react';
import { useState } from 'react';

import { API_URL } from '../api/client.ts';
import type { UserContext } from '../../../shared/flag-types.ts';
import { buildCurlSnippet, buildNodeSnippet } from '../lib/snippets.js';
import { secondaryButtonClass } from '../lib/styles.ts';

type Tab = 'curl' | 'node';

const TABS: { value: Tab; label: string; note: string }[] = [
    {
        value: 'curl',
        label: 'cURL',
        note: 'Uses the user above and a client key. Save a change, run it again and compare.',
    },
    {
        value: 'node',
        label: 'Node SDK',
        note: 'For your server, with a server key. The SDK is in the Flagpost repository (sdk/ and shared/), not on npm.',
    },
];

interface ConnectSnippetProps {
    flagKey: string;
    user: UserContext;
    clientKey: string;
}

function ConnectSnippet({ flagKey, user, clientKey }: ConnectSnippetProps) {
    const [tab, setTab] = useState<Tab>('curl');
    const [copiedText, setCopiedText] = useState<string | null>(null);
    const [copyFailed, setCopyFailed] = useState(false);

    const input = { apiUrl: API_URL, flagKey, user };
    const snippet = tab === 'curl' ? buildCurlSnippet(input, clientKey) : buildNodeSnippet(input);
    const copied = copiedText === snippet;
    const Icon = copied ? Check : Copy;

    async function handleCopy() {
        setCopyFailed(false);
        try {
            await navigator.clipboard.writeText(snippet);
            setCopiedText(snippet);
        } catch {
            setCopyFailed(true);
        }
    }

    return (
        <div className="mt-3 rounded-lg border border-border bg-surface">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border px-4 py-2.5">
                <h3 className="text-sm font-semibold">Connect your app</h3>
                <div role="group" aria-label="Snippet language" className="flex gap-1">
                    {TABS.map(({ value, label }) => (
                        <button
                            key={value}
                            type="button"
                            aria-pressed={tab === value}
                            onClick={() => {
                                setTab(value);
                                setCopyFailed(false);
                            }}
                            className={`rounded-md px-2.5 py-1 text-sm ${
                                tab === value
                                    ? 'bg-accent-soft font-medium text-accent-text'
                                    : 'text-muted hover:text-text'
                            }`}
                        >
                            {label}
                        </button>
                    ))}
                </div>
                <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className={`${secondaryButtonClass} ml-auto flex items-center gap-1.5`}
                >
                    <Icon aria-hidden="true" className="size-4" />
                    <span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span>
                </button>
            </div>
            <pre className="px-4 py-3 font-mono text-xs leading-relaxed wrap-anywhere whitespace-pre-wrap">
                <code>{snippet}</code>
            </pre>
            <p className="border-t border-border px-4 py-2 text-xs text-muted">
                {TABS.find((option) => option.value === tab)?.note}
            </p>
            {copyFailed && (
                <p role="alert" className="px-4 pb-3 text-sm text-danger-text">
                    Could not copy. Select the text and copy it by hand.
                </p>
            )}
        </div>
    );
}

export default ConnectSnippet;
