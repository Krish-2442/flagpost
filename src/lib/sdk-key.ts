import { createHash, randomBytes } from 'node:crypto';

import type { SdkKeyKind } from '../generated/prisma/client.js';

export interface GeneratedSdkKey {
    plaintext: string;
    prefix: string;
    keyHash: string;
}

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
