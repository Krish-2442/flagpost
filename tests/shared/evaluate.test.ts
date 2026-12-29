import { describe, expect, it } from 'vitest';

import { bucketOf } from '../../shared/bucketing.js';
import { evaluateFlag } from '../../shared/evaluate.js';
import type { FlagSnapshot, Rule, UserContext } from '../../shared/flag-types.js';

const FLAG = 'dark-mode';

const acmeRule: Rule = {
    id: 'r_acme01',
    conditions: [{ attribute: 'email', op: 'endsWith', value: '@acme.test' }],
    serve: true,
};

const blockIndiaRule: Rule = {
    id: 'r_block1',
    conditions: [{ attribute: 'country', op: 'in', values: ['IN'] }],
    serve: false,
};

function snapshot(overrides: Partial<FlagSnapshot> = {}): FlagSnapshot {
    return { enabled: true, rolloutBps: 0, rules: [], ...overrides };
}

function findUser(predicate: (bucket: number) => boolean): UserContext {
    for (let i = 0; i < 10_000; i++) {
        const key = `user-${i}`;
        if (predicate(bucketOf(FLAG, key))) {
            return { key };
        }
    }

    throw new Error('no user found for predicate');
}

describe('evaluateFlag reasons', () => {
    it('returns FLAG_NOT_FOUND when the snapshot is missing', () => {
        const result = evaluateFlag(undefined, FLAG, { key: 'user-1' });
        expect(result).toEqual({
            enabled: false,
            reason: 'FLAG_NOT_FOUND',
            bucket: bucketOf(FLAG, 'user-1'),
        });
    });

    it('returns FLAG_OFF before looking at rules or rollout', () => {
        const flag = snapshot({ enabled: false, rolloutBps: 10_000, rules: [acmeRule] });
        const result = evaluateFlag(flag, FLAG, {
            key: 'user-1',
            attributes: { email: 'a@acme.test' },
        });

        expect(result.enabled).toBe(false);
        expect(result.reason).toBe('FLAG_OFF');
        expect(result.matchedRuleId).toBeUndefined();
    });

    it('returns RULE_MATCH with the rule id and its serve value', () => {
        const flag = snapshot({ rolloutBps: 0, rules: [acmeRule] });
        const result = evaluateFlag(flag, FLAG, {
            key: 'user-1',
            attributes: { email: 'dev@acme.test' },
        });

        expect(result).toEqual({
            enabled: true,
            reason: 'RULE_MATCH',
            matchedRuleId: 'r_acme01',
            bucket: bucketOf(FLAG, 'user-1'),
        });
    });

    it('lets a serve:false rule turn off a user who is inside the rollout', () => {
        const flag = snapshot({ rolloutBps: 10_000, rules: [blockIndiaRule] });
        const result = evaluateFlag(flag, FLAG, { key: 'user-1', attributes: { country: 'IN' } });

        expect(result.enabled).toBe(false);
        expect(result.reason).toBe('RULE_MATCH');
    });

    it('returns ROLLOUT_IN when bucket < rolloutBps and ROLLOUT_OUT otherwise', () => {
        const flag = snapshot({ rolloutBps: 5000 });
        const lowUser = findUser((bucket) => bucket < 5000);
        const highUser = findUser((bucket) => bucket >= 5000);

        expect(evaluateFlag(flag, FLAG, lowUser)).toMatchObject({
            enabled: true,
            reason: 'ROLLOUT_IN',
        });
        expect(evaluateFlag(flag, FLAG, highUser)).toMatchObject({
            enabled: false,
            reason: 'ROLLOUT_OUT',
        });
    });

    it('treats 0 bps as nobody and 10000 bps as everybody', () => {
        for (let i = 0; i < 500; i++) {
            const context = { key: `user-${i}` };
            expect(evaluateFlag(snapshot({ rolloutBps: 0 }), FLAG, context).enabled).toBe(false);
            expect(evaluateFlag(snapshot({ rolloutBps: 10_000 }), FLAG, context).enabled).toBe(
                true,
            );
        }
    });

    it('always returns the bucket, on every path', () => {
        const context = { key: 'user-42', attributes: { email: 'x@acme.test' } };
        const expected = bucketOf(FLAG, 'user-42');

        expect(evaluateFlag(undefined, FLAG, context).bucket).toBe(expected);
        expect(evaluateFlag(snapshot({ enabled: false }), FLAG, context).bucket).toBe(expected);
        expect(evaluateFlag(snapshot({ rules: [acmeRule] }), FLAG, context).bucket).toBe(expected);
        expect(evaluateFlag(snapshot(), FLAG, context).bucket).toBe(expected);
    });
});

describe('evaluateFlag rules', () => {
    it('uses the first matching rule in order', () => {
        const allowFirst: Rule = { ...acmeRule, id: 'r_first1' };
        const denySecond: Rule = { ...acmeRule, id: 'r_secnd1', serve: false };
        const context = { key: 'user-1', attributes: { email: 'dev@acme.test' } };

        const result = evaluateFlag(snapshot({ rules: [allowFirst, denySecond] }), FLAG, context);
        expect(result.matchedRuleId).toBe('r_first1');
        expect(result.enabled).toBe(true);

        const reversed = evaluateFlag(snapshot({ rules: [denySecond, allowFirst] }), FLAG, context);
        expect(reversed.matchedRuleId).toBe('r_secnd1');
        expect(reversed.enabled).toBe(false);
    });

    it('requires every condition in a rule to match', () => {
        const rule: Rule = {
            id: 'r_both01',
            conditions: [
                { attribute: 'country', op: 'in', values: ['US', 'CA'] },
                { attribute: 'plan', op: 'in', values: ['pro'] },
            ],
            serve: true,
        };
        const flag = snapshot({ rules: [rule] });

        const both = evaluateFlag(flag, FLAG, {
            key: 'u',
            attributes: { country: 'US', plan: 'pro' },
        });
        const onlyOne = evaluateFlag(flag, FLAG, {
            key: 'u',
            attributes: { country: 'US', plan: 'free' },
        });

        expect(both.reason).toBe('RULE_MATCH');
        expect(onlyOne.reason).toBe('ROLLOUT_OUT');
    });

    it('treats a missing attribute as a non-match for every operator, including notIn', () => {
        const rules: Rule[] = [
            {
                id: 'r_in0001',
                conditions: [{ attribute: 'country', op: 'in', values: ['US'] }],
                serve: true,
            },
            {
                id: 'r_nin001',
                conditions: [{ attribute: 'country', op: 'notIn', values: ['US'] }],
                serve: true,
            },
            {
                id: 'r_end001',
                conditions: [{ attribute: 'email', op: 'endsWith', value: '.test' }],
                serve: true,
            },
            {
                id: 'r_gte001',
                conditions: [{ attribute: 'age', op: 'gte', value: 18 }],
                serve: true,
            },
        ];

        for (const rule of rules) {
            const result = evaluateFlag(snapshot({ rules: [rule] }), FLAG, { key: 'user-1' });
            expect(result.reason).toBe('ROLLOUT_OUT');
        }
    });

    it('does not block a user whose attribute is missing, so the rollout still decides', () => {
        const everyone = snapshot({ rolloutBps: 10_000, rules: [blockIndiaRule] });
        const nobody = snapshot({ rolloutBps: 0, rules: [blockIndiaRule] });

        expect(evaluateFlag(everyone, FLAG, { key: 'user-1' })).toMatchObject({
            enabled: true,
            reason: 'ROLLOUT_IN',
        });
        expect(evaluateFlag(nobody, FLAG, { key: 'user-1' })).toMatchObject({
            enabled: false,
            reason: 'ROLLOUT_OUT',
        });
    });

    it('evaluates notIn and gte against present attributes', () => {
        const notUs: Rule = {
            id: 'r_notus1',
            conditions: [{ attribute: 'country', op: 'notIn', values: ['US'] }],
            serve: true,
        };
        const adults: Rule = {
            id: 'r_adult1',
            conditions: [{ attribute: 'age', op: 'gte', value: 18 }],
            serve: true,
        };

        expect(
            evaluateFlag(snapshot({ rules: [notUs] }), FLAG, {
                key: 'u',
                attributes: { country: 'DE' },
            }).reason,
        ).toBe('RULE_MATCH');
        expect(
            evaluateFlag(snapshot({ rules: [notUs] }), FLAG, {
                key: 'u',
                attributes: { country: 'US' },
            }).reason,
        ).toBe('ROLLOUT_OUT');
        expect(
            evaluateFlag(snapshot({ rules: [adults] }), FLAG, { key: 'u', attributes: { age: 18 } })
                .reason,
        ).toBe('RULE_MATCH');
        expect(
            evaluateFlag(snapshot({ rules: [adults] }), FLAG, { key: 'u', attributes: { age: 17 } })
                .reason,
        ).toBe('ROLLOUT_OUT');
    });

    it('fails closed on type mismatches', () => {
        const adults: Rule = {
            id: 'r_adult1',
            conditions: [{ attribute: 'age', op: 'gte', value: 18 }],
            serve: true,
        };
        const result = evaluateFlag(snapshot({ rules: [adults] }), FLAG, {
            key: 'u',
            attributes: { age: '30' },
        });

        expect(result.reason).toBe('ROLLOUT_OUT');
    });

    it('can target the user key directly through the "key" attribute', () => {
        const pinned: Rule = {
            id: 'r_pin001',
            conditions: [{ attribute: 'key', op: 'in', values: ['user-007'] }],
            serve: true,
        };

        expect(evaluateFlag(snapshot({ rules: [pinned] }), FLAG, { key: 'user-007' }).reason).toBe(
            'RULE_MATCH',
        );
        expect(evaluateFlag(snapshot({ rules: [pinned] }), FLAG, { key: 'user-008' }).reason).toBe(
            'ROLLOUT_OUT',
        );
    });

    it('never matches a rule that has no conditions', () => {
        const empty: Rule = { id: 'r_empty1', conditions: [], serve: true };
        const result = evaluateFlag(snapshot({ rules: [empty] }), FLAG, { key: 'user-1' });

        expect(result.reason).toBe('ROLLOUT_OUT');
    });

    it('keeps every 10% user enabled after moving to 50%', () => {
        const atTen = snapshot({ rolloutBps: 1000 });
        const atFifty = snapshot({ rolloutBps: 5000 });

        for (let i = 0; i < 5000; i++) {
            const context = { key: `user-${i}` };
            if (evaluateFlag(atTen, FLAG, context).enabled) {
                expect(evaluateFlag(atFifty, FLAG, context).enabled).toBe(true);
            }
        }
    });
});
