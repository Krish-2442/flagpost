import { z } from 'zod';

import { flagKeySchema } from '../flags/flags.validation.js';

const MAX_ATTRIBUTES = 50;
const MAX_FLAG_KEYS = 100;

const attributeName = z
    .string()
    .min(1)
    .max(64)
    .regex(/^[A-Za-z_][A-Za-z0-9_.-]*$/, 'Invalid attribute name');
const attributeValue = z.union([z.string().max(256), z.number(), z.boolean()]);

export const evaluateSchema = z.object({
    context: z.strictObject({
        key: z.string().min(1).max(256),
        attributes: z
            .record(attributeName, attributeValue)
            .refine((attrs) => Object.keys(attrs).length <= MAX_ATTRIBUTES, {
                message: `At most ${MAX_ATTRIBUTES} attributes`,
            })
            .optional(),
    }),
    flagKeys: z.array(flagKeySchema).min(1).max(MAX_FLAG_KEYS).optional(),
});

export type EvaluateInput = z.infer<typeof evaluateSchema>;
