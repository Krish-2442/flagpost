import { useMemo, useState } from 'react';

import { evaluateFlag } from '../../../shared/evaluate.ts';
import type { FlagSnapshot, Reason } from '../../../shared/flag-types.ts';
import { demoUsers } from '../lib/demoUsers.ts';
import ExplainPanel from './ExplainPanel.tsx';
import UserGrid from './UserGrid.tsx';

const LEGEND: { label: string; reason: Reason; enabled: boolean }[] = [
    { label: 'On by rollout', reason: 'ROLLOUT_IN', enabled: true },
    { label: 'On by rule', reason: 'RULE_MATCH', enabled: true },
    { label: 'Off by rule', reason: 'RULE_MATCH', enabled: false },
    { label: 'Off', reason: 'ROLLOUT_OUT', enabled: false },
];

interface SimulatorProps {
    flagKey: string;
    snapshot: FlagSnapshot | undefined;
    editing: boolean;
}

function Simulator({ flagKey, snapshot, editing }: SimulatorProps) {
    const [selectedIndex, setSelectedIndex] = useState(0);
    const evaluations = useMemo(
        () => demoUsers.map((user) => evaluateFlag(snapshot, flagKey, user)),
        [snapshot, flagKey],
    );
    const enabledCount = evaluations.filter((evaluation) => evaluation.enabled).length;
    const selectedUser = demoUsers[selectedIndex];
    const selectedEvaluation = evaluations[selectedIndex];

    return (
        <section className="min-w-0 rounded-lg border border-border bg-surface p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                <h2 className="font-semibold">Who gets it</h2>
                <p className="text-sm">
                    <span className="font-mono font-medium">{enabledCount}</span> of{' '}
                    {demoUsers.length} users
                </p>
            </div>
            <p className="mt-1 text-xs text-muted">
                {editing ? 'Previewing unsaved edits' : 'Previews edits before you save'}, run in
                your browser with the server&apos;s rule engine. Select a user to see why.
            </p>
            <div className="mt-3">
                <UserGrid
                    users={demoUsers}
                    evaluations={evaluations}
                    selectedIndex={selectedIndex}
                    onSelect={setSelectedIndex}
                />
            </div>
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-secondary">
                {LEGEND.map(({ label, reason, enabled }) => (
                    <li key={label} className="flex items-center gap-1.5">
                        <span className="grid size-4 place-items-center">
                            <span className="dot" data-reason={reason} data-enabled={enabled} />
                        </span>
                        {label}
                    </li>
                ))}
            </ul>
            {selectedUser && selectedEvaluation && (
                <div className="mt-4">
                    <ExplainPanel
                        user={selectedUser}
                        evaluation={selectedEvaluation}
                        snapshot={snapshot}
                    />
                </div>
            )}
        </section>
    );
}

export default Simulator;
