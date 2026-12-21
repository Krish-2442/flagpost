import type { SdkKey, SdkKeyKind } from '../../generated/prisma/client.js';
import { AppError } from '../../lib/app-error.js';
import type { AuthContext } from '../../lib/jwt.js';
import { prisma } from '../../lib/prisma-client.js';
import { generateSdkKey } from '../../lib/sdk-key.js';
import { isUniqueViolation } from '../auth/auth.service.js';
import type { CreateSdkKeyInput } from './sdk-keys.validation.js';

const MAX_PREFIX_ATTEMPTS = 3;

export interface SdkKeyView {
    id: string;
    environmentId: string;
    kind: SdkKeyKind;
    name: string;
    prefix: string;
    createdAt: Date;
    revokedAt: Date | null;
    lastUsedAt: Date | null;
}

export interface CreatedSdkKey {
    key: SdkKeyView;
    plaintext: string;
}

function toSdkKeyView(key: SdkKey): SdkKeyView {
    return {
        id: key.id,
        environmentId: key.environmentId,
        kind: key.kind,
        name: key.name,
        prefix: key.prefix,
        createdAt: key.createdAt,
        revokedAt: key.revokedAt,
        lastUsedAt: key.lastUsedAt,
    };
}

async function assertWorkspaceEnvironment(auth: AuthContext, environmentId: string): Promise<void> {
    const environment = await prisma.environment.findFirst({
        where: { id: environmentId, workspaceId: auth.workspaceId },
        select: { id: true },
    });
    if (!environment) {
        throw new AppError(404, 'ENVIRONMENT_NOT_FOUND', 'Environment not found');
    }
}

export async function listSdkKeys(auth: AuthContext, environmentId: string): Promise<SdkKeyView[]> {
    await assertWorkspaceEnvironment(auth, environmentId);
    const keys = await prisma.sdkKey.findMany({
        where: { environmentId },
        orderBy: { createdAt: 'desc' },
    });
    return keys.map(toSdkKeyView);
}

export async function createSdkKey(
    auth: AuthContext,
    environmentId: string,
    input: CreateSdkKeyInput,
): Promise<CreatedSdkKey> {
    await assertWorkspaceEnvironment(auth, environmentId);

    // The 8-hex prefix is unique in the table; a random clash is rare, so just draw again.
    for (let attempt = 1; attempt <= MAX_PREFIX_ATTEMPTS; attempt++) {
        const generated = generateSdkKey(input.kind);
        try {
            const key = await prisma.sdkKey.create({
                data: {
                    environmentId,
                    kind: input.kind,
                    name: input.name,
                    prefix: generated.prefix,
                    keyHash: generated.keyHash,
                },
            });
            return { key: toSdkKeyView(key), plaintext: generated.plaintext };
        } catch (err) {
            if (!isUniqueViolation(err)) {
                throw err;
            }
        }
    }

    throw new AppError(503, 'KEY_GENERATION_FAILED', 'Could not generate a unique SDK key');
}

export async function revokeSdkKey(auth: AuthContext, keyId: string): Promise<void> {
    const key = await prisma.sdkKey.findFirst({
        where: { id: keyId, environment: { workspaceId: auth.workspaceId } },
        select: { id: true, revokedAt: true },
    });
    if (!key) {
        throw new AppError(404, 'SDK_KEY_NOT_FOUND', 'SDK key not found');
    }

    // Revoking twice keeps the original timestamp.
    if (!key.revokedAt) {
        await prisma.sdkKey.update({ where: { id: key.id }, data: { revokedAt: new Date() } });
    }
}
