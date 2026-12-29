import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { BUCKET_COUNT, bucketOf } from '../../shared/bucketing.js';
import { evaluateFlag } from '../../shared/evaluate.js';

function referenceBucket(flagKey: string, userKey: string): number {
    const digest = createHash('sha256').update(`${flagKey}:${userKey}`, 'utf8').digest();
    return digest.readUInt32BE(0) % BUCKET_COUNT;
}

function usersInRollout(rolloutBps: number): Set<string> {
    const flag = { enabled: true, rolloutBps, rules: [] };
    const users = new Set<string>();
    for (let i = 0; i < 20_000; i++) {
        const key = `user-${i}`;
        if (evaluateFlag(flag, 'search-v2', { key }).enabled) {
            users.add(key);
        }
    }
    return users;
}

describe('bucketOf', () => {
    it('follows the documented formula: first 32 bits of SHA-256(flagKey:userKey) % 10000', () => {
        for (let i = 1; i <= 200; i++) {
            const userKey = `user-${String(i).padStart(3, '0')}`;
            expect(bucketOf('new-checkout', userKey)).toBe(
                referenceBucket('new-checkout', userKey),
            );
        }
    });

    it('is deterministic and always an integer in 0..9999', () => {
        for (let i = 0; i < 5000; i++) {
            const bucket = bucketOf('dark-mode', `user-${i}`);
            expect(Number.isInteger(bucket)).toBe(true);
            expect(bucket).toBeGreaterThanOrEqual(0);
            expect(bucket).toBeLessThan(BUCKET_COUNT);
            expect(bucketOf('dark-mode', `user-${i}`)).toBe(bucket);
        }
    });

    it('puts 24.5%-25.5% of 100,000 sequential keys inside a 25% rollout', () => {
        let inside = 0;
        for (let i = 0; i < 100_000; i++) {
            if (bucketOf('new-checkout', `user-${i}`) < 2500) {
                inside++;
            }
        }

        expect(inside).toBeGreaterThanOrEqual(24_500);
        expect(inside).toBeLessThanOrEqual(25_500);
    });

    it('only adds users when the rollout grows from 10% to 50%', () => {
        const atTen = usersInRollout(1000);
        const atFifty = usersInRollout(5000);
        const dropped = [...atTen].filter((key) => !atFifty.has(key));

        expect(dropped).toEqual([]);
        expect(atTen.size / 20_000).toBeCloseTo(0.1, 1);
        expect(atFifty.size / 20_000).toBeCloseTo(0.5, 1);
    });

    it('salts by flag key so two 50% rollouts overlap on about 25% of users', () => {
        let both = 0;
        const total = 20_000;
        for (let i = 0; i < total; i++) {
            const inA = bucketOf('flag-a', `user-${i}`) < 5000;
            const inB = bucketOf('flag-b', `user-${i}`) < 5000;
            if (inA && inB) {
                both++;
            }
        }

        expect(both / total).toBeGreaterThan(0.235);
        expect(both / total).toBeLessThan(0.265);
    });
});
