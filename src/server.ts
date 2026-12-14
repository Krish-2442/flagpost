import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';

const app = createApp();

const server = app.listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, 'Flagpost API listening');
});

function shutdown(signal: string): void {
    logger.info({ signal }, 'Shutting down');
    server.close(() => {
        process.exit(0);
    });
    // SSE connections never close on their own, so force exit after a grace period.
    setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
