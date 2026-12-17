import { jwtVerify, SignJWT } from 'jose';

import { env } from '../config/env.js';
import type { Role } from '../generated/prisma/client.js';

export interface AuthContext {
    userId: string;
    workspaceId: string;
    role: Role;
}

const secret = new TextEncoder().encode(env.JWT_SECRET);
const ROLES: string[] = ['ADMIN', 'EDITOR', 'VIEWER'];

export async function signToken(auth: AuthContext): Promise<string> {
    return new SignJWT({ wid: auth.workspaceId, role: auth.role })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(auth.userId)
        .setIssuedAt()
        .setExpirationTime('12h')
        .sign(secret);
}

// Returns null for any invalid, expired or malformed token so callers map it to a single 401.
export async function verifyToken(token: string): Promise<AuthContext | null> {
    try {
        const { payload } = await jwtVerify(token, secret, { algorithms: ['HS256'] });
        const { sub, wid, role } = payload;

        if (typeof sub !== 'string' || typeof wid !== 'string' || typeof role !== 'string') {
            return null;
        }
        if (!ROLES.includes(role)) {
            return null;
        }

        return { userId: sub, workspaceId: wid, role: role as Role };
    } catch {
        return null;
    }
}
