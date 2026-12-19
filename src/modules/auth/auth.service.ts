import { Prisma } from '../../generated/prisma/client.js';
import type { Role, User } from '../../generated/prisma/client.js';
import { AppError } from '../../lib/app-error.js';
import { signToken } from '../../lib/jwt.js';
import type { AuthContext } from '../../lib/jwt.js';
import { hashPassword, verifyPassword } from '../../lib/password.js';
import { prisma } from '../../lib/prisma-client.js';
import type { CreateMemberInput, LoginInput, RegisterInput } from './auth.validation.js';

export const DEFAULT_ENVIRONMENT_KEYS = ['development', 'production'];

export interface PublicUser {
    id: string;
    email: string;
    role: Role;
    workspaceId: string;
}

export interface AuthResult {
    token: string;
    user: PublicUser;
}

export interface MeResult {
    user: PublicUser;
    workspace: { id: string; name: string; isDemo: boolean };
    environments: { id: string; key: string; configVersion: number }[];
}

export function toPublicUser(user: User): PublicUser {
    return { id: user.id, email: user.email, role: user.role, workspaceId: user.workspaceId };
}

export async function issueToken(user: User): Promise<string> {
    return signToken({ userId: user.id, workspaceId: user.workspaceId, role: user.role });
}

export function isUniqueViolation(err: unknown): boolean {
    return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

export async function register(input: RegisterInput): Promise<AuthResult> {
    const passwordHash = await hashPassword(input.password);

    try {
        const workspace = await prisma.workspace.create({
            data: {
                name: input.workspaceName,
                users: { create: { email: input.email, passwordHash, role: 'ADMIN' } },
                environments: { create: DEFAULT_ENVIRONMENT_KEYS.map((key) => ({ key })) },
            },
            include: { users: true },
        });

        const user = workspace.users[0];
        if (!user) {
            throw new Error('Workspace created without its admin user');
        }
        return { token: await issueToken(user), user: toPublicUser(user) };
    } catch (err) {
        if (isUniqueViolation(err)) {
            throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists');
        }
        throw err;
    }
}

export async function login(input: LoginInput): Promise<AuthResult> {
    const user = await prisma.user.findUnique({ where: { email: input.email } });

    if (!user) {
        // Burn the same scrypt cost so response time does not reveal which emails exist.
        await hashPassword(input.password);
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect');
    }

    const valid = await verifyPassword(input.password, user.passwordHash);
    if (!valid) {
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect');
    }

    return { token: await issueToken(user), user: toPublicUser(user) };
}

export async function getMe(auth: AuthContext): Promise<MeResult> {
    const user = await prisma.user.findUnique({
        where: { id: auth.userId },
        include: {
            workspace: {
                include: { environments: { orderBy: { key: 'asc' } } },
            },
        },
    });

    if (!user) {
        throw new AppError(401, 'UNAUTHORIZED', 'User no longer exists');
    }

    return {
        user: toPublicUser(user),
        workspace: {
            id: user.workspace.id,
            name: user.workspace.name,
            isDemo: user.workspace.isDemo,
        },
        environments: user.workspace.environments.map((environment) => ({
            id: environment.id,
            key: environment.key,
            configVersion: Number(environment.configVersion),
        })),
    };
}

export async function createMember(
    auth: AuthContext,
    input: CreateMemberInput,
): Promise<PublicUser> {
    const passwordHash = await hashPassword(input.password);

    try {
        const user = await prisma.user.create({
            data: {
                workspaceId: auth.workspaceId,
                email: input.email,
                passwordHash,
                role: input.role,
            },
        });
        return toPublicUser(user);
    } catch (err) {
        if (isUniqueViolation(err)) {
            throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists');
        }
        throw err;
    }
}
