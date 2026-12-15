import { PrismaPg } from '@prisma/adapter-pg';

import { env } from '../config/env.js';
import { PrismaClient } from '../generated/prisma/client.js';

// Neon Free caps connections, and SSE streams never hold one, so a small pool is enough.
const adapter = new PrismaPg({ connectionString: env.DATABASE_URL, max: 5 });

export const prisma = new PrismaClient({ adapter });
