import { execFileSync } from 'node:child_process';

import type { TestProject } from 'vitest/node';

import { assertLocalTestDatabase } from './db-guard.js';

export default function setup(project: TestProject): void {
    const databaseUrl = assertLocalTestDatabase(project.config.env.DATABASE_URL);

    // prisma.config.ts reads DIRECT_URL, so point it at the test database for this run only.
    execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
        env: { ...process.env, DIRECT_URL: databaseUrl },
        stdio: 'pipe',
    });
}
