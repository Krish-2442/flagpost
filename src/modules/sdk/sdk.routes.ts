import { Router } from 'express';

import { requireSdkKey } from '../../middleware/sdk-auth.js';
import * as sdkController from './sdk.controller.js';

export const sdkRouter = Router();

sdkRouter.get('/config', requireSdkKey('SERVER'), sdkController.getConfig);
sdkRouter.post('/evaluate', requireSdkKey('CLIENT'), sdkController.evaluate);
