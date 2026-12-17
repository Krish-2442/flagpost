import type { NextFunction, Request, Response } from 'express';

import type { Role } from '../generated/prisma/client.js';
import { AppError } from '../lib/app-error.js';
import { getAuth } from './require-auth.js';

const ROLE_RANK: Record<Role, number> = { VIEWER: 1, EDITOR: 2, ADMIN: 3 };

// Roles are ordered, so `requireRole('EDITOR')` also admits ADMIN.
export function requireRole(minimum: Role) {
    return (req: Request, _res: Response, next: NextFunction): void => {
        const auth = getAuth(req);
        if (ROLE_RANK[auth.role] < ROLE_RANK[minimum]) {
            throw new AppError(403, 'FORBIDDEN', `Requires ${minimum} role or higher`);
        }
        next();
    };
}
