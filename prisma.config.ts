import { existsSync } from 'node:fs';

import { defineConfig, env } from 'prisma/config';

// The Prisma CLI does not read .env on its own; variables already exported in the shell win.
if (existsSync('.env')) {
    process.loadEnvFile('.env');
}

export default defineConfig({
    schema: 'prisma/schema.prisma',
    migrations: {
        path: 'prisma/migrations',
    },
    datasource: {
        // Migrations need a direct (non-pooled) connection; the app uses the pooled DATABASE_URL.
        url: env('DIRECT_URL'),
    },
});
