import type { NextFunction, Request, Response } from 'express';

import { AppError } from '../lib/app-error.js';
import { verifyToken } from '../lib/jwt.js';
import type { AuthContext } from '../lib/jwt.js';

declare module 'express-serve-static-core' {
    interface Request {
        auth?: AuthContext;
    }
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
        throw new AppError(401, 'UNAUTHORIZED', 'Missing bearer token');
    }

    const auth = await verifyToken(header.slice('Bearer '.length).trim());
    if (!auth) {
        throw new AppError(401, 'UNAUTHORIZED', 'Invalid or expired token');
    }

    req.auth = auth;
    next();
}

export function getAuth(req: Request): AuthContext {
    if (!req.auth) {
        throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }
    return req.auth;
}
