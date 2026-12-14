export type Condition =
    | { attribute: string; op: 'in'; values: string[] }
    | { attribute: string; op: 'notIn'; values: string[] }
    | { attribute: string; op: 'endsWith'; value: string }
    | { attribute: string; op: 'gte'; value: number };

export type ConditionOp = Condition['op'];

export interface Rule {
    id: string;
    description?: string;
    conditions: Condition[];
    serve: boolean;
}

export type AttributeValue = string | number | boolean;

export interface UserContext {
    key: string;
    attributes?: Record<string, AttributeValue>;
}

export interface FlagSnapshot {
    enabled: boolean;
    rolloutBps: number;
    rules: Rule[];
}

export type Reason = 'FLAG_NOT_FOUND' | 'FLAG_OFF' | 'RULE_MATCH' | 'ROLLOUT_IN' | 'ROLLOUT_OUT';

export interface Evaluation {
    enabled: boolean;
    reason: Reason;
    matchedRuleId?: string;
    bucket: number;
}
