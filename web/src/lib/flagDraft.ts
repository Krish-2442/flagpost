import type { Condition, ConditionOp, FlagSnapshot, Rule } from '../../../shared/flag-types.js';

export const MAX_RULES = 20;
export const MAX_CONDITIONS = 5;
const MAX_VALUES = 50;

export function createCondition(op: ConditionOp, attribute: string): Condition {
    switch (op) {
        case 'in':
        case 'notIn':
            return { attribute, op, values: [] };
        case 'endsWith':
            return { attribute, op, value: '' };
        case 'gte':
            return { attribute, op, value: 0 };
    }
}

export function createRule(): Rule {
    return {
        id: `r_${crypto.randomUUID().replaceAll('-', '').slice(0, 8)}`,
        conditions: [createCondition('in', 'country')],
        serve: true,
    };
}

function cleanCondition(condition: Condition): Condition {
    const attribute = condition.attribute.trim();
    switch (condition.op) {
        case 'in':
        case 'notIn': {
            const values = condition.values.map((value) => value.trim()).filter(Boolean);
            return { ...condition, attribute, values };
        }
        case 'endsWith':
            return { ...condition, attribute, value: condition.value.trim() };
        case 'gte':
            return { ...condition, attribute };
    }
}

// Drafts keep the raw text of list inputs, so clean them before evaluating or saving.
export function cleanSnapshot(snapshot: FlagSnapshot): FlagSnapshot {
    return {
        enabled: snapshot.enabled,
        rolloutBps: snapshot.rolloutBps,
        rules: snapshot.rules.map((rule) => ({
            ...rule,
            conditions: rule.conditions.map(cleanCondition),
        })),
    };
}

function findConditionProblem(condition: Condition): string | null {
    if (!condition.attribute) {
        return 'enter an attribute name';
    }

    switch (condition.op) {
        case 'in':
        case 'notIn':
            if (condition.values.length === 0) {
                return `enter at least one value for ${condition.attribute}`;
            }
            if (condition.values.length > MAX_VALUES) {
                return `use at most ${MAX_VALUES} values for ${condition.attribute}`;
            }
            return null;
        case 'endsWith':
            return condition.value ? null : `enter the ending for ${condition.attribute}`;
        case 'gte':
            return Number.isFinite(condition.value)
                ? null
                : `enter a number for ${condition.attribute}`;
    }
}

export function findRuleProblem(rules: Rule[]): string | null {
    for (const [index, rule] of rules.entries()) {
        for (const condition of rule.conditions) {
            const problem = findConditionProblem(condition);
            if (problem) {
                return `Rule ${index + 1}: ${problem}.`;
            }
        }
    }
    return null;
}

export function describeSnapshot(snapshot: FlagSnapshot): string {
    const ruleCount = snapshot.rules.length;
    const rules = ruleCount === 1 ? '1 rule' : `${ruleCount} rules`;
    return `${snapshot.enabled ? 'On' : 'Off'}, ${snapshot.rolloutBps / 100}%, ${rules}`;
}
