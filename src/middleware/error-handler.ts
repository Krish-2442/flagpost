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

function hasErrorType(err: unknown, type: string): boolean {
    return typeof err === 'object' && err !== null && 'type' in err && err.type === type;
}

// Express and body-parser put a 4xx `status` on errors caused by the request itself.
function getClientErrorStatus(err: unknown): number | null {
    if (!(err instanceof Error) || !('status' in err) || typeof err.status !== 'number') {
        return null;
    }
    return err.status >= 400 && err.status < 500 ? err.status : null;
}

function describeFirstIssue(err: ZodError): string {
    const issue = err.issues[0];
    if (!issue) {
        return 'Invalid request';
    }

    const field = issue.path.join('.');
    return field ? `${field}: ${issue.message}` : issue.message;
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
            error: {
                code: 'VALIDATION_ERROR',
                message: describeFirstIssue(err),
                details: err.issues,
            },
        };
        res.status(400).json(body);
        return;
    }

    if (hasErrorType(err, 'entity.parse.failed')) {
        res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Malformed JSON body' } });
        return;
    }

    if (hasErrorType(err, 'entity.too.large')) {
        res.status(413).json({
            error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large' },
        });
        return;
    }

    const clientErrorStatus = getClientErrorStatus(err);
    if (clientErrorStatus !== null) {
        res.status(clientErrorStatus).json({
            error: { code: 'BAD_REQUEST', message: 'The request could not be read' },
        });
        return;
    }

    logger.error({ err }, 'Unhandled error');
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' } });
}
