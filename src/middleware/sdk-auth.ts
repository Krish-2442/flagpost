import type { NextFunction, Request, Response } from 'express';

import type { SdkKeyKind } from '../generated/prisma/client.js';
import { AppError } from '../lib/app-error.js';
import { prisma } from '../lib/prisma-client.js';
import { parseSdkKey, sdkKeyMatches } from '../lib/sdk-key.js';

const LAST_USED_WRITE_INTERVAL_MS = 60_000;

export interface SdkContext {
    keyId: string;
    environmentId: string;
    kind: SdkKeyKind;
}

declare module 'express-serve-static-core' {
    interface Request {
        sdk?: SdkContext;
    }
}

export function requireSdkKey(kind: SdkKeyKind) {
    return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
        const header = req.headers.authorization;
        if (!header || !header.startsWith('Bearer ')) {
            throw new AppError(401, 'INVALID_SDK_KEY', 'Missing SDK key');
        }

        const plaintext = header.slice('Bearer '.length).trim();
        const parsed = parseSdkKey(plaintext);
        if (!parsed) {
            throw new AppError(401, 'INVALID_SDK_KEY', 'Malformed SDK key');
        }

        const key = await prisma.sdkKey.findUnique({ where: { prefix: parsed.prefix } });
        if (!key || !sdkKeyMatches(plaintext, key.keyHash)) {
            throw new AppError(401, 'INVALID_SDK_KEY', 'Unknown SDK key');
        }
        if (key.revokedAt) {
            throw new AppError(401, 'SDK_KEY_REVOKED', 'This SDK key has been revoked');
        }
        if (key.kind !== kind) {
            throw new AppError(403, 'WRONG_SDK_KEY_KIND', `This endpoint requires a ${kind} key`);
        }

        // Throttled so a busy SDK does not turn every read into a write.
        const now = Date.now();
        if (!key.lastUsedAt || now - key.lastUsedAt.getTime() > LAST_USED_WRITE_INTERVAL_MS) {
            await prisma.sdkKey.update({
                where: { id: key.id },
                data: { lastUsedAt: new Date(now) },
            });
        }

        req.sdk = { keyId: key.id, environmentId: key.environmentId, kind: key.kind };
        next();
    };
}

export function getSdk(req: Request): SdkContext {
    if (!req.sdk) {
        throw new AppError(401, 'INVALID_SDK_KEY', 'SDK key required');
    }
    return req.sdk;
}
