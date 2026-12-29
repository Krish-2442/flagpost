import { useState } from 'react';

import { getSession } from '../api/client.ts';
import type { Session } from '../api/client.ts';

const DISMISSED_KEY = 'fp:guide-dismissed';

function isDismissed(): boolean {
    try {
        return sessionStorage.getItem(DISMISSED_KEY) !== null;
    } catch {
        return false;
    }
}

function rememberDismissed(): void {
    try {
        sessionStorage.setItem(DISMISSED_KEY, '1');
    } catch {
        // Storage is blocked; the guide can show again after a reload.
    }
}

// Only demo sessions carry a client key, so the guide opens itself for demo visitors alone.
function shouldAutoOpen(session: Session | null): boolean {
    return Boolean(session?.clientKey) && !isDismissed();
}

export function useGuide() {
    const [open, setOpen] = useState(() => shouldAutoOpen(getSession()));

    function close() {
        rememberDismissed();
        setOpen(false);
    }

    function toggle() {
        if (open) {
            close();
        } else {
            setOpen(true);
        }
    }

    function openForDemo(session: Session) {
        if (shouldAutoOpen(session)) {
            setOpen(true);
        }
    }

    return { open, close, toggle, openForDemo };
}
