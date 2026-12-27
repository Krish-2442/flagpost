import type { Evaluation, FlagSnapshot, UserContext } from '../../../shared/flag-types.ts';

interface ExplainPanelProps {
    user: UserContext;
    evaluation: Evaluation;
    snapshot: FlagSnapshot | undefined;
}

function explain(evaluation: Evaluation, snapshot: FlagSnapshot | undefined): string {
    const rolloutBps = snapshot?.rolloutBps ?? 0;

    switch (evaluation.reason) {
        case 'FLAG_NOT_FOUND':
            return 'This flag does not exist in this environment.';
        case 'FLAG_OFF':
            return 'The flag is off, so rules and rollout are skipped.';
        case 'RULE_MATCH': {
            const index =
                snapshot?.rules.findIndex((rule) => rule.id === evaluation.matchedRuleId) ?? -1;
            const description = snapshot?.rules[index]?.description;
            const name = index === -1 ? `Rule ${evaluation.matchedRuleId}` : `Rule ${index + 1}`;
            const label = description ? `${name} (${description})` : name;
            return `${label} matched first and turns the flag ${evaluation.enabled ? 'on' : 'off'}.`;
        }
        case 'ROLLOUT_IN':
            return `No rule matched. Bucket ${evaluation.bucket} is below ${rolloutBps}, so the rollout includes this user.`;
        case 'ROLLOUT_OUT':
            return `No rule matched. Bucket ${evaluation.bucket} is not below ${rolloutBps}, so the rollout leaves this user out.`;
    }
}

function ExplainPanel({ user, evaluation, snapshot }: ExplainPanelProps) {
    const attributes = Object.entries(user.attributes ?? {});

    return (
        <div className="rounded-md border border-border p-3 text-sm">
            <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 font-mono font-medium wrap-anywhere">{user.key}</span>
                <span
                    className={
                        evaluation.enabled ? 'font-medium text-accent-text' : 'text-text-secondary'
                    }
                >
                    {evaluation.enabled ? 'On' : 'Off'}
                </span>
            </div>
            <p className="mt-1.5">{explain(evaluation, snapshot)}</p>
            <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-xs">
                <dt className="text-muted">reason</dt>
                <dd className="font-mono">{evaluation.reason}</dd>
                <dt className="text-muted">bucket</dt>
                <dd className="font-mono">{evaluation.bucket} of 10000</dd>
                {attributes.map(([name, value]) => (
                    <div key={name} className="contents">
                        <dt className="text-muted wrap-anywhere">{name}</dt>
                        <dd className="font-mono wrap-anywhere">{String(value)}</dd>
                    </div>
                ))}
            </dl>
        </div>
    );
}

export default ExplainPanel;
