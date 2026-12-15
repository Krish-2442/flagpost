import { useEffect, useSyncExternalStore } from 'react';

export type Theme = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'fp:theme';
const DARK_QUERY = '(prefers-color-scheme: dark)';

function parseTheme(value: string | null): Theme {
    return value === 'light' || value === 'dark' ? value : 'system';
}

function readStoredTheme(): Theme {
    try {
        return parseTheme(localStorage.getItem(STORAGE_KEY));
    } catch {
        return 'system'; // localStorage blocked (privacy mode, sandboxed iframe)
    }
}

// Module-level store so every useTheme() caller shares one value, even when storage is blocked.
let currentTheme: Theme = readStoredTheme();
const listeners = new Set<() => void>();

function setCurrentTheme(next: Theme) {
    currentTheme = next;
    for (const listener of listeners) {
        listener();
    }
}

function handleStorage(event: StorageEvent) {
    // key is null when another tab calls localStorage.clear()
    if (event.key === STORAGE_KEY || event.key === null) {
        setCurrentTheme(parseTheme(event.key === null ? null : event.newValue));
    }
}

function subscribeToTheme(onChange: () => void) {
    listeners.add(onChange);
    if (listeners.size === 1) {
        window.addEventListener('storage', handleStorage);
    }
    return () => {
        listeners.delete(onChange);
        if (listeners.size === 0) {
            window.removeEventListener('storage', handleStorage);
        }
    };
}

function subscribeToSystem(onChange: () => void) {
    const query = window.matchMedia(DARK_QUERY);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
}

function applyTheme(isDark: boolean) {
    const root = document.documentElement;
    if (root.classList.contains('dark') === isDark) {
        root.style.colorScheme = isDark ? 'dark' : 'light'; // already in sync, e.g. first mount
        return;
    }
    root.classList.add('theme-switching'); // pause transitions so colors swap in one frame
    root.classList.toggle('dark', isDark);
    root.style.colorScheme = isDark ? 'dark' : 'light';
    void getComputedStyle(root).color; // flush styles while transitions are paused
    requestAnimationFrame(() => root.classList.remove('theme-switching'));
}

function setTheme(next: Theme) {
    try {
        if (next === 'system') {
            localStorage.removeItem(STORAGE_KEY);
        } else {
            localStorage.setItem(STORAGE_KEY, next);
        }
    } catch {
        // Not persisted, but the choice still applies for this session.
    }
    setCurrentTheme(next);
}

export function useTheme() {
    const theme = useSyncExternalStore(
        subscribeToTheme,
        () => currentTheme,
        (): Theme => 'system',
    );
    const systemIsDark = useSyncExternalStore(
        subscribeToSystem,
        () => window.matchMedia(DARK_QUERY).matches,
        () => false,
    );
    const resolvedTheme =
        theme === 'dark' || (theme === 'system' && systemIsDark) ? 'dark' : 'light';

    useEffect(() => {
        applyTheme(resolvedTheme === 'dark');
    }, [resolvedTheme]);

    return { theme, resolvedTheme, setTheme };
}
