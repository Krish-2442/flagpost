import { z } from 'zod';

// PostgreSQL cannot store NUL in text or jsonb, so reject it here instead of failing on the write.
export const safeText = z
    .string()
    .refine((value) => !value.includes('\0'), 'Must not contain NUL characters');
