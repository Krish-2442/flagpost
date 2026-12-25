import { evaluateFlag } from '../../../shared/evaluate.js';
import type { Evaluation, UserContext } from '../../../shared/flag-types.js';
import { AppError } from '../../lib/app-error.js';
import { prisma } from '../../lib/prisma-client.js';
import {
    buildEnvironmentConfig,
    resolveConditionalConfig,
} from '../environments/environments.service.js';
import type { ConditionalConfig } from '../environments/environments.service.js';
import type { EvaluateInput } from './sdk.validation.js';

export interface EvaluateResult {
    version: number;
    evaluations: Record<string, Evaluation>;
}

async function readConfigVersion(environmentId: string): Promise<bigint> {
    const environment = await prisma.environment.findUnique({
        where: { id: environmentId },
        select: { configVersion: true },
    });
    if (!environment) {
        throw new AppError(404, 'ENVIRONMENT_NOT_FOUND', 'Environment not found');
    }
    return environment.configVersion;
}

export async function getServerConfig(
    environmentId: string,
    ifNoneMatch: string | undefined,
): Promise<ConditionalConfig> {
    const configVersion = await readConfigVersion(environmentId);
    return resolveConditionalConfig(environmentId, configVersion, ifNoneMatch);
}

// Client keys ship to browsers, so only decisions leave the server; rules stay private.
export async function evaluateForClient(
    environmentId: string,
    input: EvaluateInput,
): Promise<EvaluateResult> {
    const configVersion = await readConfigVersion(environmentId);
    const config = await buildEnvironmentConfig(environmentId, Number(configVersion));

    const context: UserContext = { key: input.context.key };
    if (input.context.attributes) {
        context.attributes = input.context.attributes;
    }

    const flagKeys = input.flagKeys ?? Object.keys(config.flags);
    const evaluations: Record<string, Evaluation> = {};
    for (const flagKey of flagKeys) {
        // hasOwn keeps keys like "constructor" from resolving to Object.prototype members.
        const snapshot = Object.hasOwn(config.flags, flagKey) ? config.flags[flagKey] : undefined;
        evaluations[flagKey] = evaluateFlag(snapshot, flagKey, context);
    }

    return { version: config.version, evaluations };
}
