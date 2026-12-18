import { useEffect, useState } from 'react';

export type Theme = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'fp:theme';
const DARK_QUERY = '(prefers-color-scheme: dark)';

function readStoredTheme(): Theme {
    try {
        const value = localStorage.getItem(STORAGE_KEY);
        return value === 'light' || value === 'dark' ? value : 'system';
    } catch {
        return 'system';
    }
}

export function useTheme() {
    const [theme, setThemeState] = useState<Theme>(readStoredTheme);
    const [systemIsDark, setSystemIsDark] = useState(() => window.matchMedia(DARK_QUERY).matches);

    useEffect(() => {
        const query = window.matchMedia(DARK_QUERY);

        function handleSystemChange(event: MediaQueryListEvent) {
            setSystemIsDark(event.matches);
        }

        // The storage event fires only in other tabs, keeping open tabs in sync.
        function handleStorage() {
            setThemeState(readStoredTheme());
        }

        query.addEventListener('change', handleSystemChange);
        window.addEventListener('storage', handleStorage);

        return () => {
            query.removeEventListener('change', handleSystemChange);
            window.removeEventListener('storage', handleStorage);
        };
    }, []);

    const resolvedTheme =
        theme === 'dark' || (theme === 'system' && systemIsDark) ? 'dark' : 'light';

    useEffect(() => {
        document.documentElement.classList.toggle('dark', resolvedTheme === 'dark');
        document.documentElement.style.colorScheme = resolvedTheme;
    }, [resolvedTheme]);

    function setTheme(next: Theme) {
        try {
            if (next === 'system') {
                localStorage.removeItem(STORAGE_KEY);
            } else {
                localStorage.setItem(STORAGE_KEY, next);
            }
        } catch {
            // Storage is blocked; the choice still applies until the page reloads.
        }
        setThemeState(next);
    }

    return { theme, resolvedTheme, setTheme };
}
