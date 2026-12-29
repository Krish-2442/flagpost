import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { closeAll } from './lib/sse-hub.js';

const app = createApp();

const server = app.listen(env.PORT, (err?: Error) => {
    // Express 5 also calls this when the port cannot be opened.
    if (err) {
        logger.error({ err, port: env.PORT }, 'Flagpost API could not start');
        process.exit(1);
    }

    logger.info({ port: env.PORT, env: env.NODE_ENV }, 'Flagpost API listening');
});

function shutdown(signal: string): void {
    logger.info({ signal }, 'Shutting down');
    server.close(() => {
        process.exit(0);
    });
    // SSE connections never close on their own and would keep server.close() waiting.
    closeAll();
    setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
