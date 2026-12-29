import { bucketOf } from './bucketing.js';
import type { Condition, Evaluation, FlagSnapshot, Rule, UserContext } from './flag-types.js';

function readAttribute(context: UserContext, attribute: string): unknown {
    if (attribute === 'key') {
        return context.key;
    }

    return context.attributes?.[attribute];
}

// A missing or wrongly typed attribute never matches, so the next rule or the rollout decides.
// A block rule therefore does not stop a user whose attribute is missing.
function conditionMatches(condition: Condition, context: UserContext): boolean {
    const value = readAttribute(context, condition.attribute);

    switch (condition.op) {
        case 'in':
            return typeof value === 'string' && condition.values.includes(value);
        case 'notIn':
            return typeof value === 'string' && !condition.values.includes(value);
        case 'endsWith':
            return typeof value === 'string' && value.endsWith(condition.value);
        case 'gte':
            return typeof value === 'number' && value >= condition.value;
        default:
            return false;
    }
}

// A rule with no conditions never matches; it would otherwise silently override the rollout.
function ruleMatches(rule: Rule, context: UserContext): boolean {
    if (rule.conditions.length === 0) {
        return false;
    }

    for (const condition of rule.conditions) {
        if (!conditionMatches(condition, context)) {
            return false;
        }
    }

    return true;
}

export function evaluateFlag(
    snapshot: FlagSnapshot | undefined,
    flagKey: string,
    context: UserContext,
): Evaluation {
    const bucket = bucketOf(flagKey, context.key);

    if (snapshot === undefined) {
        return { enabled: false, reason: 'FLAG_NOT_FOUND', bucket };
    }

    if (!snapshot.enabled) {
        return { enabled: false, reason: 'FLAG_OFF', bucket };
    }

    for (const rule of snapshot.rules) {
        if (ruleMatches(rule, context)) {
            return { enabled: rule.serve, reason: 'RULE_MATCH', matchedRuleId: rule.id, bucket };
        }
    }

    if (bucket < snapshot.rolloutBps) {
        return { enabled: true, reason: 'ROLLOUT_IN', bucket };
    }

    return { enabled: false, reason: 'ROLLOUT_OUT', bucket };
}
