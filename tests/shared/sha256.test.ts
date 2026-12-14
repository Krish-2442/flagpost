import { createHash, randomBytes, randomInt } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { sha256 } from '../../shared/sha256.js';

const encoder = new TextEncoder();

function hashHex(bytes: Uint8Array): string {
    return Buffer.from(sha256(bytes)).toString('hex');
}

function nodeHex(bytes: Uint8Array): string {
    return createHash('sha256').update(bytes).digest('hex');
}

describe('sha256', () => {
    it('matches the published FIPS 180-4 test vectors', () => {
        expect(hashHex(encoder.encode(''))).toBe(
            'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        );
        expect(hashHex(encoder.encode('abc'))).toBe(
            'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
        );
        expect(
            hashHex(encoder.encode('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')),
        ).toBe('248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
    });

    it('matches node:crypto at every padding boundary', () => {
        for (const length of [1, 55, 56, 57, 63, 64, 65, 119, 120, 128, 1000]) {
            const bytes = new Uint8Array(length).fill(0x61);
            expect(hashHex(bytes)).toBe(nodeHex(bytes));
        }
    });

    it('matches node:crypto on multi-byte UTF-8 input', () => {
        const bytes = encoder.encode('new-checkout:josé@例え.jp');
        expect(hashHex(bytes)).toBe(nodeHex(bytes));
    });

    it('matches node:crypto on 1,000 random inputs', () => {
        for (let i = 0; i < 1000; i++) {
            const bytes = new Uint8Array(randomBytes(randomInt(0, 300)));
            expect(hashHex(bytes)).toBe(nodeHex(bytes));
        }
    });
});
