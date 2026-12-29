import { z } from 'zod';

import { safeText } from '../../lib/safe-text.js';

export const envParamsSchema = z.object({ envId: z.uuid() });

export const keyParamsSchema = z.object({ id: z.uuid() });

export const createSdkKeySchema = z.object({
    kind: z.enum(['SERVER', 'CLIENT']),
    name: safeText.trim().min(1).max(60),
});

export type CreateSdkKeyInput = z.infer<typeof createSdkKeySchema>;
