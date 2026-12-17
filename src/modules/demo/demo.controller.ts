import type { Request, Response } from 'express';

import * as demoService from './demo.service.js';

export async function createDemo(_req: Request, res: Response): Promise<void> {
    const result = await demoService.createDemoWorkspace();
    res.status(201).json(result);
}
