import { randomBytes } from 'node:crypto';

export const TICKET_TTL_SECONDS = 60;

export interface StreamTicket {
    userId: string;
    environmentId: string;
    expiresAt: number;
}

const tickets = new Map<string, StreamTicket>();

export function issueStreamTicket(userId: string, environmentId: string): string {
    const now = Date.now();
    for (const [ticket, entry] of tickets) {
        if (entry.expiresAt <= now) {
            tickets.delete(ticket);
        }
    }

    const ticket = randomBytes(32).toString('base64url');
    tickets.set(ticket, { userId, environmentId, expiresAt: now + TICKET_TTL_SECONDS * 1000 });
    return ticket;
}

export function consumeStreamTicket(ticket: string): StreamTicket | null {
    const entry = tickets.get(ticket);
    // Deleted before any check, so a used ticket found later in a URL or log cannot be replayed.
    tickets.delete(ticket);

    if (!entry || entry.expiresAt <= Date.now()) {
        return null;
    }
    return entry;
}
