import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';

import type { Condition, ConditionOp, Rule } from '../../../shared/flag-types.ts';
import { createCondition, createRule, MAX_CONDITIONS, MAX_RULES } from '../lib/flagDraft.ts';
import { inputClass, secondaryButtonClass } from '../lib/styles.ts';

const OPERATORS: { op: ConditionOp; label: string }[] = [
    { op: 'in', label: 'is one of' },
    { op: 'notIn', label: 'is not one of' },
    { op: 'endsWith', label: 'ends with' },
    { op: 'gte', label: 'is at least' },
];

const iconButtonClass = 'rounded p-1 text-text-secondary hover:text-text disabled:opacity-40';

interface ConditionRowProps {
    condition: Condition;
    removable: boolean;
    onChange: (condition: Condition) => void;
    onRemove: () => void;
}

function ConditionValue({
    condition,
    onChange,
}: Pick<ConditionRowProps, 'condition' | 'onChange'>) {
    const className = `${inputClass} min-w-0 flex-1 basis-36`;

    switch (condition.op) {
        case 'in':
        case 'notIn':
            return (
                <input
                    aria-label="Values, separated by commas"
                    placeholder="IN, US"
                    value={condition.values.join(',')}
                    onChange={(event) =>
                        onChange({ ...condition, values: event.target.value.split(',') })
                    }
                    className={className}
                />
            );
        case 'endsWith':
            return (
                <input
                    aria-label="Ending"
                    placeholder="@acme.test"
                    value={condition.value}
                    onChange={(event) => onChange({ ...condition, value: event.target.value })}
                    className={className}
                />
            );
        case 'gte':
            return (
                <input
                    type="number"
                    step="any"
                    aria-label="Minimum"
                    value={Number.isNaN(condition.value) ? '' : condition.value}
                    onChange={(event) =>
                        onChange({ ...condition, value: event.target.valueAsNumber })
                    }
                    className={className}
                />
            );
    }
}

function ConditionRow({ condition, removable, onChange, onRemove }: ConditionRowProps) {
    return (
        <div className="flex flex-wrap items-center gap-2">
            <input
                aria-label="Attribute"
                placeholder="country"
                value={condition.attribute}
                onChange={(event) => onChange({ ...condition, attribute: event.target.value })}
                className={`${inputClass} w-28 font-mono`}
            />
            <select
                aria-label="Operator"
                value={condition.op}
                onChange={(event) =>
                    onChange(
                        createCondition(event.target.value as ConditionOp, condition.attribute),
                    )
                }
                className={inputClass}
            >
                {OPERATORS.map(({ op, label }) => (
                    <option key={op} value={op}>
                        {label}
                    </option>
                ))}
            </select>
            <ConditionValue condition={condition} onChange={onChange} />
            {removable && (
                <button
                    type="button"
                    aria-label="Remove condition"
                    onClick={onRemove}
                    className={iconButtonClass}
                >
                    <X aria-hidden="true" className="size-4" />
                </button>
            )}
        </div>
    );
}

interface RuleCardProps {
    rule: Rule;
    index: number;
    ruleCount: number;
    onChange: (rule: Rule) => void;
    onMove: (offset: number) => void;
    onRemove: () => void;
}

function RuleCard({ rule, index, ruleCount, onChange, onMove, onRemove }: RuleCardProps) {
    const name = `rule ${index + 1}`;

    function updateCondition(position: number, condition: Condition) {
        const conditions = rule.conditions.map((current, i) =>
            i === position ? condition : current,
        );
        onChange({ ...rule, conditions });
    }

    function removeCondition(position: number) {
        onChange({ ...rule, conditions: rule.conditions.filter((_, i) => i !== position) });
    }

    return (
        <li className="rounded-md border border-border p-3">
            <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 text-sm font-medium wrap-anywhere">
                    {index + 1}. {rule.description || 'Match users where'}
                </span>
                <span className="flex shrink-0 items-center">
                    <button
                        type="button"
                        aria-label={`Move ${name} up`}
                        disabled={index === 0}
                        onClick={() => onMove(-1)}
                        className={iconButtonClass}
                    >
                        <ArrowUp aria-hidden="true" className="size-4" />
                    </button>
                    <button
                        type="button"
                        aria-label={`Move ${name} down`}
                        disabled={index === ruleCount - 1}
                        onClick={() => onMove(1)}
                        className={iconButtonClass}
                    >
                        <ArrowDown aria-hidden="true" className="size-4" />
                    </button>
                    <button
                        type="button"
                        aria-label={`Remove ${name}`}
                        onClick={onRemove}
                        className={iconButtonClass}
                    >
                        <X aria-hidden="true" className="size-4" />
                    </button>
                </span>
            </div>

            <div className="mt-2 space-y-2">
                {rule.conditions.map((condition, position) => (
                    <ConditionRow
                        key={position}
                        condition={condition}
                        removable={rule.conditions.length > 1}
                        onChange={(next) => updateCondition(position, next)}
                        onRemove={() => removeCondition(position)}
                    />
                ))}
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                <button
                    type="button"
                    disabled={rule.conditions.length >= MAX_CONDITIONS}
                    onClick={() =>
                        onChange({
                            ...rule,
                            conditions: [...rule.conditions, createCondition('in', '')],
                        })
                    }
                    className="text-accent-text hover:underline disabled:opacity-50"
                >
                    Add condition
                </button>
                <label className="flex items-center gap-2">
                    Then turn the flag
                    <select
                        value={rule.serve ? 'on' : 'off'}
                        onChange={(event) =>
                            onChange({ ...rule, serve: event.target.value === 'on' })
                        }
                        className={inputClass}
                    >
                        <option value="on">on</option>
                        <option value="off">off</option>
                    </select>
                </label>
            </div>
        </li>
    );
}

interface RuleEditorProps {
    rules: Rule[];
    onChange: (rules: Rule[]) => void;
}

function RuleEditor({ rules, onChange }: RuleEditorProps) {
    function moveRule(index: number, offset: number) {
        const next = [...rules];
        const [moved] = next.splice(index, 1);
        if (moved) {
            next.splice(index + offset, 0, moved);
            onChange(next);
        }
    }

    return (
        <div>
            <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-medium">Rules</h3>
                <button
                    type="button"
                    disabled={rules.length >= MAX_RULES}
                    onClick={() => onChange([...rules, createRule()])}
                    className={`${secondaryButtonClass} flex items-center gap-1.5`}
                >
                    <Plus aria-hidden="true" className="size-4" />
                    Add rule
                </button>
            </div>
            <p className="mt-1 text-xs text-muted">
                Checked from top to bottom. The first rule whose conditions all match decides.
            </p>
            {rules.length > 0 && (
                <ol className="mt-3 space-y-3">
                    {rules.map((rule, index) => (
                        <RuleCard
                            key={rule.id}
                            rule={rule}
                            index={index}
                            ruleCount={rules.length}
                            onChange={(next) =>
                                onChange(rules.map((current, i) => (i === index ? next : current)))
                            }
                            onMove={(offset) => moveRule(index, offset)}
                            onRemove={() => onChange(rules.filter((_, i) => i !== index))}
                        />
                    ))}
                </ol>
            )}
        </div>
    );
}

export default RuleEditor;
