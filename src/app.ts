import cors from 'cors';
import express from 'express';
import type { Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';

import { env } from './config/env.js';
import { AppError } from './lib/app-error.js';
import { logger } from './lib/logger.js';
import { prisma } from './lib/prisma-client.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { demoRouter } from './modules/demo/demo.routes.js';
import { environmentsRouter } from './modules/environments/environments.routes.js';
import { flagsRouter } from './modules/flags/flags.routes.js';
import { sdkKeysRouter } from './modules/sdk-keys/sdk-keys.routes.js';
import { sdkRouter } from './modules/sdk/sdk.routes.js';

export function createApp(): Express {
    const app = express();

    // Render has three proxy hops; a lower count keys rate limits on an internal proxy address.
    app.set('trust proxy', 3);
    // ETags are set manually from config_version, never from hashed bodies.
    app.set('etag', false);

    app.use(helmet());
    // CLIENT keys are used from customers' own websites, so this one route accepts any origin.
    app.use(
        '/sdk/v1/evaluate',
        cors({
            origin: '*',
            methods: ['POST'],
            allowedHeaders: ['Authorization', 'Content-Type'],
        }),
    );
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

    // Hitting the database here also wakes a suspended Neon compute before real traffic arrives.
    app.get('/health', async (_req, res) => {
        try {
            await prisma.$queryRaw`SELECT 1`;
        } catch (err) {
            logger.warn({ err }, 'Health check database query failed');
            throw new AppError(503, 'DATABASE_UNAVAILABLE', 'Database is not reachable yet');
        }
        res.json({ status: 'ok' });
    });

    app.use('/api', authRouter);
    app.use('/api', demoRouter);
    app.use('/api', flagsRouter);
    app.use('/api', environmentsRouter);
    app.use('/api', sdkKeysRouter);
    app.use('/sdk/v1', sdkRouter);

    app.use(notFoundHandler);
    app.use(errorHandler);

    return app;
}
