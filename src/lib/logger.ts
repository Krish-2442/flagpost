import { pino } from 'pino';

import { env } from '../config/env.js';

// SDK keys travel in the same Authorization header as JWTs, so one redaction covers both.
export const logger = pino({
    level: env.LOG_LEVEL,
    redact: ['req.headers.authorization'],
});
