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
