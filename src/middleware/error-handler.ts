import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';

import { AppError } from '../lib/app-error.js';
import { logger } from '../lib/logger.js';

interface ErrorBody {
    error: {
        code: string;
        message: string;
        details?: unknown;
    };
}

function isBodyParseError(err: unknown): boolean {
    return (
        typeof err === 'object' &&
        err !== null &&
        'type' in err &&
        err.type === 'entity.parse.failed'
    );
}

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
    next(new AppError(404, 'NOT_FOUND', `Route ${req.method} ${req.path} not found`));
}

// Express only treats a middleware as an error handler when it declares all four arguments.
export function errorHandler(
    err: unknown,
    _req: Request,
    res: Response,
    _next: NextFunction,
): void {
    if (err instanceof AppError) {
        const body: ErrorBody = { error: { code: err.code, message: err.message } };
        if (err.details !== undefined) {
            body.error.details = err.details;
        }
        res.status(err.statusCode).json(body);
        return;
    }

    if (err instanceof ZodError) {
        const body: ErrorBody = {
            error: { code: 'VALIDATION_ERROR', message: 'Invalid request', details: err.issues },
        };
        res.status(400).json(body);
        return;
    }

    if (isBodyParseError(err)) {
        res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Malformed JSON body' } });
        return;
    }

    logger.error({ err }, 'Unhandled error');
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' } });
}
