const API_URL: string = import.meta.env.VITE_API_URL ?? 'http://localhost:4001';
const SESSION_KEY = 'fp:session';

export const SESSION_EXPIRED_EVENT = 'fp:session-expired';

export type Role = 'ADMIN' | 'EDITOR' | 'VIEWER';

export interface Session {
    token: string;
    clientKey: string | null;
}

export interface User {
    id: string;
    email: string;
    role: Role;
    workspaceId: string;
}

export interface Me {
    user: User;
    workspace: { id: string; name: string; isDemo: boolean };
    environments: { id: string; key: string; configVersion: number }[];
}

export interface FlagEnvironment {
    environmentId: string;
    environmentKey: string;
    enabled: boolean;
    rolloutBps: number;
    version: number;
}

export interface FlagSummary {
    key: string;
    description: string;
    createdAt: string;
    environments: FlagEnvironment[];
}

export interface Credentials {
    email: string;
    password: string;
}

interface RequestOptions {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
    body?: unknown;
    ifMatch?: string;
    ifNoneMatch?: string;
}

interface ErrorBody {
    error?: { code?: string; message?: string; details?: unknown };
}

export class ApiError extends Error {
    readonly status: number;
    readonly code: string;
    readonly details: unknown;

    constructor(status: number, code: string, message: string, details?: unknown) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
        this.code = code;
        this.details = details;
    }
}

function readStoredSession(): Session | null {
    try {
        const stored = sessionStorage.getItem(SESSION_KEY);
        return stored ? (JSON.parse(stored) as Session) : null;
    } catch {
        return null;
    }
}

let session = readStoredSession();

export function getSession(): Session | null {
    return session;
}

export function setSession(next: Session | null): void {
    session = next;
    try {
        if (next) {
            sessionStorage.setItem(SESSION_KEY, JSON.stringify(next));
        } else {
            sessionStorage.removeItem(SESSION_KEY);
        }
    } catch {
        // Storage is blocked; the session still lasts until the page reloads.
    }
}

async function toApiError(response: Response): Promise<ApiError> {
    let body: ErrorBody | null = null;
    try {
        body = (await response.json()) as ErrorBody | null;
    } catch {
        // Proxies in front of the API can answer with HTML instead of JSON.
    }

    const code = body?.error?.code ?? 'UNKNOWN_ERROR';
    const message = body?.error?.message ?? `Request failed with status ${response.status}`;
    return new ApiError(response.status, code, message, body?.error?.details);
}

// Resolves for 2xx and 304, so callers that need the ETag can read it from the response.
export async function send(path: string, options: RequestOptions = {}): Promise<Response> {
    const token = session?.token;
    const headers = new Headers();
    if (token) {
        headers.set('Authorization', `Bearer ${token}`);
    }
    if (options.body !== undefined) {
        headers.set('Content-Type', 'application/json');
    }
    if (options.ifMatch) {
        headers.set('If-Match', options.ifMatch);
    }
    if (options.ifNoneMatch) {
        headers.set('If-None-Match', options.ifNoneMatch);
    }

    let response: Response;
    try {
        response = await fetch(`${API_URL}${path}`, {
            method: options.method ?? 'GET',
            headers,
            body: options.body === undefined ? undefined : JSON.stringify(options.body),
            // With the browser cache on, a 304 would reach this code as a 200.
            cache: 'no-store',
        });
    } catch {
        throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the server. Try again.');
    }

    if (response.ok || response.status === 304) {
        return response;
    }

    // A late 401 for an old token must not end a session that started after it.
    if (response.status === 401 && token && token === session?.token) {
        window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    }
    throw await toApiError(response);
}

async function request<T>(path: string, options?: RequestOptions): Promise<T> {
    const response = await send(path, options);
    return (await response.json()) as T;
}

export async function isServerUp(): Promise<boolean> {
    try {
        const response = await fetch(`${API_URL}/health`, {
            cache: 'no-store',
            signal: AbortSignal.timeout(10_000),
        });
        return response.ok;
    } catch {
        return false;
    }
}

export async function login(credentials: Credentials): Promise<Session> {
    const result = await request<{ token: string }>('/api/auth/login', {
        method: 'POST',
        body: credentials,
    });
    return { token: result.token, clientKey: null };
}

export async function register(input: Credentials & { workspaceName: string }): Promise<Session> {
    const result = await request<{ token: string }>('/api/auth/register', {
        method: 'POST',
        body: input,
    });
    return { token: result.token, clientKey: null };
}

export async function startDemo(): Promise<Session> {
    const result = await request<{ token: string; clientKey: string }>('/api/demo', {
        method: 'POST',
    });
    return { token: result.token, clientKey: result.clientKey };
}

export function getMe(): Promise<Me> {
    return request<Me>('/api/auth/me');
}

export async function listFlags(): Promise<FlagSummary[]> {
    const result = await request<{ flags: FlagSummary[] }>('/api/flags');
    return result.flags;
}

export async function createFlag(input: {
    key: string;
    description: string;
}): Promise<FlagSummary> {
    const result = await request<{ flag: FlagSummary }>('/api/flags', {
        method: 'POST',
        body: input,
    });
    return result.flag;
}
