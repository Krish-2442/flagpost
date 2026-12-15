import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

export type Theme = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'fp:theme';
const DARK_QUERY = '(prefers-color-scheme: dark)';

function readStoredTheme(): Theme {
    try {
        const value = localStorage.getItem(STORAGE_KEY);
        return value === 'light' || value === 'dark' ? value : 'system';
    } catch {
        return 'system'; // localStorage blocked (privacy mode, sandboxed iframe)
    }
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

export function useTheme() {
    const [theme, setThemeState] = useState<Theme>(readStoredTheme);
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

    const setTheme = useCallback((next: Theme) => {
        try {
            if (next === 'system') {
                localStorage.removeItem(STORAGE_KEY);
            } else {
                localStorage.setItem(STORAGE_KEY, next);
            }
        } catch {
            // Not persisted, but the choice still applies for this session.
        }
        setThemeState(next);
    }, []);

    return { theme, resolvedTheme, setTheme };
}
