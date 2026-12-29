import { z } from 'zod';

import { safeText } from '../../lib/safe-text.js';

const MAX_RULES = 20;
const MAX_CONDITIONS = 5;
const MAX_VALUES = 50;

export const flagKeySchema = z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9][a-z0-9-]*$/, 'Use lowercase letters, digits and dashes');

const auditIdSchema = z.string().regex(/^[1-9]\d{0,17}$/, 'Must be an audit event id');

const attribute = z
    .string()
    .min(1)
    .max(64)
    .regex(/^[A-Za-z_][A-Za-z0-9_.-]*$/, 'Invalid attribute name');
const stringValue = safeText.min(1).max(256);
const stringList = z.array(stringValue).min(1).max(MAX_VALUES);

const conditionSchema = z.discriminatedUnion('op', [
    z.strictObject({ attribute, op: z.literal('in'), values: stringList }),
    z.strictObject({ attribute, op: z.literal('notIn'), values: stringList }),
    z.strictObject({ attribute, op: z.literal('endsWith'), value: stringValue }),
    z.strictObject({ attribute, op: z.literal('gte'), value: z.number() }),
]);

const ruleSchema = z.strictObject({
    id: z.string().regex(/^r_[a-z0-9]{6,16}$/, 'Rule id must look like r_abc123'),
    description: safeText.trim().max(140).optional(),
    conditions: z.array(conditionSchema).min(1).max(MAX_CONDITIONS),
    serve: z.boolean(),
});

export const snapshotSchema = z.strictObject({
    enabled: z.boolean(),
    rolloutBps: z.number().int().min(0).max(10000),
    rules: z
        .array(ruleSchema)
        .max(MAX_RULES)
        .refine((rules) => new Set(rules.map((rule) => rule.id)).size === rules.length, {
            message: 'Rule ids must be unique',
        }),
});

export const createFlagSchema = z.object({
    key: flagKeySchema,
    description: safeText.trim().max(280).default(''),
});

export const configParamsSchema = z.object({
    flagKey: flagKeySchema,
    envId: z.uuid(),
});

export const rollbackSchema = z.object({
    auditEventId: auditIdSchema,
});

export const auditQuerySchema = z.object({
    cursor: auditIdSchema.optional(),
});

export type SnapshotInput = z.infer<typeof snapshotSchema>;
export type CreateFlagInput = z.infer<typeof createFlagSchema>;
