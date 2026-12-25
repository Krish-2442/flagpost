import { Monitor, Moon, Sun } from 'lucide-react';

import { useTheme } from '../hooks/useTheme.ts';
import type { Theme } from '../hooks/useTheme.ts';

const OPTIONS: { value: Theme; label: string; icon: typeof Sun }[] = [
    { value: 'system', label: 'System theme', icon: Monitor },
    { value: 'light', label: 'Light theme', icon: Sun },
    { value: 'dark', label: 'Dark theme', icon: Moon },
];

function ThemeToggle() {
    const { theme, setTheme } = useTheme();

    return (
        <div
            role="group"
            aria-label="Theme"
            className="flex rounded-md border border-border bg-surface p-0.5"
        >
            {OPTIONS.map(({ value, label, icon: Icon }) => (
                <button
                    key={value}
                    type="button"
                    aria-label={label}
                    aria-pressed={theme === value}
                    title={label}
                    onClick={() => setTheme(value)}
                    className={`rounded p-1.5 ${
                        theme === value
                            ? 'bg-accent-soft text-accent-text'
                            : 'text-muted hover:text-text'
                    }`}
                >
                    <Icon aria-hidden="true" className="size-4" />
                </button>
            ))}
        </div>
    );
}

export default ThemeToggle;
