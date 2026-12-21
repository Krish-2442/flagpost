import { z } from 'zod';

export const envParamsSchema = z.object({ envId: z.uuid() });

export const keyParamsSchema = z.object({ id: z.uuid() });

export const createSdkKeySchema = z.object({
    kind: z.enum(['SERVER', 'CLIENT']),
    name: z.string().trim().min(1).max(60),
});

export type CreateSdkKeyInput = z.infer<typeof createSdkKeySchema>;
