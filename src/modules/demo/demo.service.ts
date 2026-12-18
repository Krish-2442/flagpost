import { randomBytes } from 'node:crypto';

import type { FlagSnapshot, Rule } from '../../../shared/flag-types.js';
import { AuditAction } from '../../generated/prisma/client.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { hashPassword } from '../../lib/password.js';
import { prisma } from '../../lib/prisma-client.js';
import { generateSdkKey } from '../../lib/sdk-key.js';
import { DEFAULT_ENVIRONMENT_KEYS, issueToken, toPublicUser } from '../auth/auth.service.js';
import type { PublicUser } from '../auth/auth.service.js';
import {
    DEMO_EMAIL_DOMAIN,
    DEMO_FLAGS,
    DEMO_MAX_AGE_MS,
    DEMO_WORKSPACE_NAME,
} from './demo.fixture.js';

export interface DemoResult {
    token: string;
    clientKey: string;
    user: PublicUser;
    environments: { id: string; key: string }[];
}

// Shared interfaces lack the index signature Prisma's JSON input type requires.
function toJson(value: FlagSnapshot | Rule[]): Prisma.InputJsonValue {
    return value as unknown as Prisma.InputJsonValue;
}

export async function createDemoWorkspace(): Promise<DemoResult> {
    // The guest never logs in with a password, so it gets an unguessable throwaway one.
    const passwordHash = await hashPassword(randomBytes(32).toString('hex'));
    const email = `guest-${randomBytes(6).toString('hex')}@${DEMO_EMAIL_DOMAIN}`;
    const serverKey = generateSdkKey('SERVER');
    const clientKey = generateSdkKey('CLIENT');
    const cutoff = new Date(Date.now() - DEMO_MAX_AGE_MS);

    const { user, environments } = await prisma.$transaction(async (tx) => {
        await tx.workspace.deleteMany({ where: { isDemo: true, createdAt: { lt: cutoff } } });

        const workspace = await tx.workspace.create({
            data: {
                name: DEMO_WORKSPACE_NAME,
                isDemo: true,
                users: { create: { email, passwordHash, role: 'ADMIN' } },
                environments: {
                    create: DEFAULT_ENVIRONMENT_KEYS.map((key) => ({ key, configVersion: 1 })),
                },
            },
            include: { users: true, environments: { orderBy: { key: 'asc' } } },
        });

        const guest = workspace.users[0];
        const development = workspace.environments.find((env) => env.key === 'development');
        if (!guest || !development) {
            throw new Error('Demo workspace created without its guest or environments');
        }

        for (const demoFlag of DEMO_FLAGS) {
            const flag = await tx.flag.create({
                data: {
                    workspaceId: workspace.id,
                    key: demoFlag.key,
                    description: demoFlag.description,
                    configs: {
                        create: workspace.environments.map((env) => ({
                            environmentId: env.id,
                            enabled: demoFlag.snapshot.enabled,
                            rolloutBps: demoFlag.snapshot.rolloutBps,
                            rules: toJson(demoFlag.snapshot.rules),
                            updatedById: guest.id,
                        })),
                    },
                },
            });

            await tx.auditEvent.createMany({
                data: workspace.environments.map((env) => ({
                    workspaceId: workspace.id,
                    flagId: flag.id,
                    environmentId: env.id,
                    actorId: guest.id,
                    action: AuditAction.CREATE,
                    toVersion: 1,
                    after: toJson(demoFlag.snapshot),
                })),
            });
        }

        await tx.sdkKey.createMany({
            data: [
                {
                    environmentId: development.id,
                    kind: 'SERVER',
                    name: 'Demo server',
                    prefix: serverKey.prefix,
                    keyHash: serverKey.keyHash,
                },
                {
                    environmentId: development.id,
                    kind: 'CLIENT',
                    name: 'Demo client',
                    prefix: clientKey.prefix,
                    keyHash: clientKey.keyHash,
                },
            ],
        });

        return { user: guest, environments: workspace.environments };
    });

    return {
        token: await issueToken(user),
        clientKey: clientKey.plaintext,
        user: toPublicUser(user),
        environments: environments.map((env) => ({ id: env.id, key: env.key })),
    };
}
