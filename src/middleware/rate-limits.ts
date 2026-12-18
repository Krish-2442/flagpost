import { rateLimit } from 'express-rate-limit';

import { AppError } from '../lib/app-error.js';

const FIFTEEN_MINUTES = 15 * 60 * 1000;

export const loginLimiter = rateLimit({
    windowMs: FIFTEEN_MINUTES,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) => {
        next(new AppError(429, 'RATE_LIMITED', 'Too many login attempts, try again later'));
    },
});

export const registerLimiter = rateLimit({
    windowMs: FIFTEEN_MINUTES,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) => {
        next(new AppError(429, 'RATE_LIMITED', 'Too many sign-up attempts, try again later'));
    },
});

export const demoLimiter = rateLimit({
    windowMs: FIFTEEN_MINUTES,
    limit: 5,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) => {
        next(new AppError(429, 'RATE_LIMITED', 'Too many demo sandboxes, try again later'));
    },
});
