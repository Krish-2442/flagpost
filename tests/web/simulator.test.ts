import { describe, expect, it } from 'vitest';

import { evaluateFlag } from '../../shared/evaluate.js';
import type { FlagSnapshot, Rule } from '../../shared/flag-types.js';
import { demoUsers } from '../../web/src/lib/demoUsers.js';
import { cleanSnapshot, createRule, findRuleProblem } from '../../web/src/lib/flagDraft.js';

function snapshotWith(rules: Rule[], rolloutBps = 0): FlagSnapshot {
    return { enabled: true, rolloutBps, rules };
}

function enabledKeys(snapshot: FlagSnapshot): string[] {
    return demoUsers
        .filter((user) => evaluateFlag(snapshot, 'new-checkout', user).enabled)
        .map((user) => user.key);
}

describe('demo users', () => {
    it('gives 400 users with unique keys', () => {
        expect(new Set(demoUsers.map((user) => user.key)).size).toBe(400);
    });

    it('keeps every enabled user when the rollout grows', () => {
        const atTen = enabledKeys(snapshotWith([], 1000));
        const atFifty = enabledKeys(snapshotWith([], 5000));

        expect(atTen.length).toBeGreaterThan(0);
        expect(atFifty.length).toBeGreaterThan(atTen.length);
        expect(atFifty).toEqual(expect.arrayContaining(atTen));
    });
});

describe('flag draft', () => {
    it('trims typed values so the preview matches what is saved', () => {
        const draft = snapshotWith([
            {
                id: 'r_test01',
                conditions: [{ attribute: ' country ', op: 'in', values: ['IN', ' US', ''] }],
                serve: true,
            },
        ]);
        const cleaned = cleanSnapshot(draft);

        expect(cleaned.rules[0]?.conditions).toEqual([
            { attribute: 'country', op: 'in', values: ['IN', 'US'] },
        ]);
        expect(enabledKeys(cleaned)).toHaveLength(160);
    });

    it('creates rules with an id the API accepts and asks for a value first', () => {
        const rule = createRule();

        expect(rule.id).toMatch(/^r_[a-z0-9]{6,16}$/);
        expect(findRuleProblem([rule])).toBe('Rule 1: enter at least one value for country.');
    });

    it('reports an empty ending and a missing number', () => {
        const rule: Rule = { id: 'r_test01', conditions: [], serve: true };

        expect(
            findRuleProblem([
                { ...rule, conditions: [{ attribute: 'email', op: 'endsWith', value: '' }] },
            ]),
        ).toBe('Rule 1: enter the ending for email.');
        expect(
            findRuleProblem([
                { ...rule, conditions: [{ attribute: 'age', op: 'gte', value: Number.NaN }] },
            ]),
        ).toBe('Rule 1: enter a number for age.');
        expect(
            findRuleProblem([
                { ...rule, conditions: [{ attribute: 'age', op: 'gte', value: 21 }] },
            ]),
        ).toBeNull();
    });
});
