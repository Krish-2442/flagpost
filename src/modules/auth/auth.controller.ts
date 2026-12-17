import type { Request, Response } from 'express';

import { getAuth } from '../../middleware/require-auth.js';
import * as authService from './auth.service.js';
import { createMemberSchema, loginSchema, registerSchema } from './auth.validation.js';

export async function register(req: Request, res: Response): Promise<void> {
    const input = registerSchema.parse(req.body);
    const result = await authService.register(input);
    res.status(201).json(result);
}

export async function login(req: Request, res: Response): Promise<void> {
    const input = loginSchema.parse(req.body);
    const result = await authService.login(input);
    res.json(result);
}

export async function me(req: Request, res: Response): Promise<void> {
    const result = await authService.getMe(getAuth(req));
    res.json(result);
}

export async function createMember(req: Request, res: Response): Promise<void> {
    const input = createMemberSchema.parse(req.body);
    const member = await authService.createMember(getAuth(req), input);
    res.status(201).json({ user: member });
}
