import { z } from 'zod';

import { safeText } from '../../lib/safe-text.js';

const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
const newPassword = z.string().min(8).max(128);

export const registerSchema = z.object({
    workspaceName: safeText.trim().min(1).max(80),
    email,
    password: newPassword,
});

export const loginSchema = z.object({
    email,
    password: z.string().min(1).max(128),
});

export const createMemberSchema = z.object({
    email,
    role: z.enum(['ADMIN', 'EDITOR', 'VIEWER']),
    password: newPassword,
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type CreateMemberInput = z.infer<typeof createMemberSchema>;
