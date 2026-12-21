import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

import type { SdkKeyKind } from '../generated/prisma/client.js';

export interface GeneratedSdkKey {
    plaintext: string;
    prefix: string;
    keyHash: string;
}

export interface ParsedSdkKey {
    kind: SdkKeyKind;
    prefix: string;
}

const SDK_KEY_PATTERN = /^fp_(srv|cli)_([0-9a-f]{8})_[0-9a-f]{32}$/;

export function hashSdkKey(plaintext: string): string {
    return createHash('sha256').update(plaintext).digest('hex');
}

// Format: fp_srv_<prefix 8 hex>_<secret 32 hex>. Only the prefix and the hash are stored.
export function generateSdkKey(kind: SdkKeyKind): GeneratedSdkKey {
    const label = kind === 'SERVER' ? 'srv' : 'cli';
    const prefix = randomBytes(4).toString('hex');
    const secret = randomBytes(16).toString('hex');
    const plaintext = `fp_${label}_${prefix}_${secret}`;

    return { plaintext, prefix, keyHash: hashSdkKey(plaintext) };
}

export function parseSdkKey(plaintext: string): ParsedSdkKey | null {
    const match = plaintext.match(SDK_KEY_PATTERN);
    if (!match || !match[1] || !match[2]) {
        return null;
    }
    return { kind: match[1] === 'srv' ? 'SERVER' : 'CLIENT', prefix: match[2] };
}

// Compares raw 32-byte digests in constant time so response timing never leaks a matching prefix.
export function sdkKeyMatches(plaintext: string, storedHash: string): boolean {
    const actual = Buffer.from(hashSdkKey(plaintext), 'hex');
    const expected = Buffer.from(storedHash, 'hex');
    if (expected.length !== actual.length) {
        return false;
    }
    return timingSafeEqual(actual, expected);
}
