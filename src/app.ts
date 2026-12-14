import cors from 'cors';
import express from 'express';
import type { Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';

import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';

export function createApp(): Express {
    const app = express();

    // Render sits behind one proxy hop; rate limiting needs the real client IP.
    app.set('trust proxy', 1);
    // ETags are set manually from config_version, never from hashed bodies.
    app.set('etag', false);

    app.use(helmet());
    app.use(
        cors({
            origin: env.CORS_ORIGINS,
            allowedHeaders: ['Authorization', 'Content-Type', 'If-Match', 'If-None-Match'],
            exposedHeaders: ['ETag'],
            credentials: false,
        }),
    );
    app.use(express.json({ limit: '100kb' }));
    app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === '/health' } }));

    app.get('/health', (_req, res) => {
        res.json({ status: 'ok' });
    });

    app.use(notFoundHandler);
    app.use(errorHandler);

    return app;
}
