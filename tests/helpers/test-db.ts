import { prisma } from '../../src/lib/prisma-client.js';

import { assertLocalTestDatabase } from './db-guard.js';

export async function resetDatabase(): Promise<void> {
    assertLocalTestDatabase(process.env.DATABASE_URL);

    await prisma.$executeRaw`
        TRUNCATE TABLE audit_events, sdk_keys, flag_configs, flags, environments, users, workspaces
        RESTART IDENTITY CASCADE
    `;
}

export async function disconnectDatabase(): Promise<void> {
    await prisma.$disconnect();
}
