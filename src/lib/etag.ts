import type { Response } from 'express';

import { AppError } from './app-error.js';

export function toEtag(version: number | bigint): string {
    return `"${version}"`;
}

export function parseIfMatch(header: string | undefined): number {
    const match = header?.trim().match(/^"(\d{1,9})"$/);
    if (!match || !match[1]) {
        throw new AppError(
            428,
            'PRECONDITION_REQUIRED',
            'If-Match header with the current config version is required',
        );
    }
    return Number(match[1]);
}

// If-None-Match may be "*" or a list of tags; GET uses weak comparison, so W/"3" matches "3".
export function ifNoneMatchHits(header: string | undefined, etag: string): boolean {
    if (!header) {
        return false;
    }
    if (header.trim() === '*') {
        return true;
    }

    for (const part of header.split(',')) {
        const tag = part.trim().replace(/^W\//, '');
        if (tag === etag) {
            return true;
        }
    }
    return false;
}

// A null body means the client's copy is current: 304 with headers only, no payload built.
export function sendConditional(res: Response, etag: string, body: object | null): void {
    res.set('ETag', etag);
    res.set('Cache-Control', 'no-cache');
    if (!body) {
        res.status(304).end();
        return;
    }
    res.json(body);
}
