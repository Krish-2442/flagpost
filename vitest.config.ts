import { defineConfig } from 'vitest/config';

const testDatabaseUrl =
    process.env.TEST_DATABASE_URL ?? 'postgresql://flagpost:flagpost@localhost:5433/flagpost_test';

export default defineConfig({
    test: {
        include: ['tests/**/*.test.ts'],
        environment: 'node',
        globalSetup: ['tests/helpers/global-setup.ts'],
        // DB test files truncate shared tables, so they must not run concurrently.
        fileParallelism: false,
        env: {
            NODE_ENV: 'test',
            LOG_LEVEL: 'silent',
            CORS_ORIGINS: 'http://localhost:5174',
            DATABASE_URL: testDatabaseUrl,
            JWT_SECRET: 'test-only-secret-that-is-at-least-32-chars',
        },
    },
});
