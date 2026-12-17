import { Router } from 'express';

import { demoLimiter } from '../../middleware/rate-limits.js';
import * as demoController from './demo.controller.js';

export const demoRouter = Router();

demoRouter.post('/demo', demoLimiter, demoController.createDemo);
