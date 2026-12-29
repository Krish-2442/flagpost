import type { Evaluation, FlagSnapshot, UserContext } from '../../../shared/flag-types.ts';

export const API_URL: string = import.meta.env.VITE_API_URL ?? 'http://localhost:4001';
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

export interface FlagConfig extends FlagSnapshot {
    flagKey: string;
    environmentId: string;
    version: number;
    updatedAt: string;
}

export interface EnvironmentConfig {
    environmentId: string;
    version: number;
    flags: Record<string, FlagSnapshot>;
}

export interface AuditEvent {
    id: string;
    action: 'CREATE' | 'UPDATE' | 'KILL' | 'ROLLBACK';
    actorEmail: string | null;
    fromVersion: number | null;
    toVersion: number;
    before: FlagSnapshot | null;
    after: FlagSnapshot;
    restoredFromId: string | null;
    createdAt: string;
}

export interface AuditPage {
    events: AuditEvent[];
    nextCursor: string | null;
}

export type SdkKeyKind = 'SERVER' | 'CLIENT';

export interface SdkKey {
    id: string;
    environmentId: string;
    kind: SdkKeyKind;
    name: string;
    prefix: string;
    createdAt: string;
    revokedAt: string | null;
    lastUsedAt: string | null;
}

export interface Credentials {
    email: string;
    password: string;
}

interface RequestOptions {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
    body?: unknown;
    token?: string;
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
    const token = options.token ?? session?.token;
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

function flagPath(flagKey: string, environmentId: string): string {
    return `/api/flags/${encodeURIComponent(flagKey)}/envs/${environmentId}`;
}

export async function getFlagConfig(flagKey: string, environmentId: string): Promise<FlagConfig> {
    const result = await request<{ config: FlagConfig }>(flagPath(flagKey, environmentId));
    return result.config;
}

export async function saveFlagConfig(
    flagKey: string,
    environmentId: string,
    snapshot: FlagSnapshot,
    version: number,
): Promise<FlagConfig> {
    const result = await request<{ config: FlagConfig }>(flagPath(flagKey, environmentId), {
        method: 'PUT',
        body: snapshot,
        ifMatch: `"${version}"`,
    });
    return result.config;
}

export async function killFlag(flagKey: string, environmentId: string): Promise<FlagConfig> {
    const result = await request<{ config: FlagConfig }>(
        `${flagPath(flagKey, environmentId)}/kill`,
        { method: 'POST' },
    );
    return result.config;
}

export async function rollbackFlag(
    flagKey: string,
    environmentId: string,
    auditEventId: string,
    version: number,
): Promise<FlagConfig> {
    const result = await request<{ config: FlagConfig }>(
        `${flagPath(flagKey, environmentId)}/rollback`,
        { method: 'POST', body: { auditEventId }, ifMatch: `"${version}"` },
    );
    return result.config;
}

export function listAuditEvents(
    flagKey: string,
    environmentId: string,
    cursor: string | null,
): Promise<AuditPage> {
    const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
    return request<AuditPage>(`${flagPath(flagKey, environmentId)}/audit${query}`);
}

export async function createStreamTicket(environmentId: string): Promise<string> {
    const result = await request<{ ticket: string }>('/api/stream-tickets', {
        method: 'POST',
        body: { environmentId },
    });
    return result.ticket;
}

export function streamUrl(environmentId: string, ticket: string): string {
    return `${API_URL}/api/environments/${environmentId}/stream?ticket=${encodeURIComponent(ticket)}`;
}

export async function listSdkKeys(environmentId: string): Promise<SdkKey[]> {
    const result = await request<{ keys: SdkKey[] }>(`/api/environments/${environmentId}/sdk-keys`);
    return result.keys;
}

export function createSdkKey(
    environmentId: string,
    input: { kind: SdkKeyKind; name: string },
): Promise<{ key: SdkKey; plaintext: string }> {
    return request(`/api/environments/${environmentId}/sdk-keys`, { method: 'POST', body: input });
}

export async function revokeSdkKey(keyId: string): Promise<void> {
    await send(`/api/sdk-keys/${keyId}`, { method: 'DELETE' });
}

export async function evaluateWithClientKey(
    clientKey: string,
    flagKey: string,
    context: UserContext,
): Promise<Evaluation> {
    const result = await request<{ evaluations: Record<string, Evaluation> }>('/sdk/v1/evaluate', {
        method: 'POST',
        body: { context, flagKeys: [flagKey] },
        token: clientKey,
    });
    const evaluation = result.evaluations[flagKey];
    if (!evaluation) {
        throw new ApiError(
            200,
            'EVALUATION_MISSING',
            'The server returned no result for this flag',
        );
    }
    return evaluation;
}
