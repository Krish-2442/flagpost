import { jwtVerify, SignJWT } from 'jose';
import { z } from 'zod';

import { env } from '../config/env.js';
import type { Role } from '../generated/prisma/client.js';

export interface AuthContext {
    userId: string;
    workspaceId: string;
    role: Role;
}

const secret = new TextEncoder().encode(env.JWT_SECRET);
const claimsSchema = z.object({
    sub: z.string(),
    wid: z.string(),
    role: z.enum(['ADMIN', 'EDITOR', 'VIEWER']),
});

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
        const claims = claimsSchema.safeParse(payload);

        if (!claims.success) {
            return null;
        }

        return {
            userId: claims.data.sub,
            workspaceId: claims.data.wid,
            role: claims.data.role,
        };
    } catch {
        return null;
    }
}
