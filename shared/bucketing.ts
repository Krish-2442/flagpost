import { sha256 } from './sha256.js';

export const BUCKET_COUNT = 10000;

const encoder = new TextEncoder();

// Bucket in 0..9999 (basis points). A user is in a rollout iff bucket < rolloutBps, so raising
// the percentage only ever adds users. Salting with the flag key keeps flags independent.
export function bucketOf(flagKey: string, userKey: string): number {
    const digest = sha256(encoder.encode(`${flagKey}:${userKey}`));
    const firstWord = new DataView(digest.buffer).getUint32(0);

    return firstWord % BUCKET_COUNT;
}
