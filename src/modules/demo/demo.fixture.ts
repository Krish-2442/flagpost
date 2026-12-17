import type { FlagSnapshot } from '../../../shared/flag-types.js';

export interface DemoFlag {
    key: string;
    description: string;
    snapshot: FlagSnapshot;
}

export const DEMO_WORKSPACE_NAME = 'Demo workspace';
export const DEMO_EMAIL_DOMAIN = 'demo.flagpost.dev';
export const DEMO_MAX_AGE_MS = 24 * 60 * 60 * 1000;

// Same snapshot in every environment so the dashboard opens on a predictable state.
export const DEMO_FLAGS: DemoFlag[] = [
    {
        key: 'new-checkout',
        description: 'Redesigned checkout flow, rolled out by percentage',
        snapshot: { enabled: true, rolloutBps: 0, rules: [] },
    },
    {
        key: 'dark-mode',
        description: 'Dark theme, on for Acme staff first',
        snapshot: {
            enabled: true,
            rolloutBps: 0,
            rules: [
                {
                    id: 'r_acme01',
                    description: 'Acme staff',
                    conditions: [{ attribute: 'email', op: 'endsWith', value: '@acme.test' }],
                    serve: true,
                },
            ],
        },
    },
    {
        key: 'search-v2',
        description: 'New search backend, not released yet',
        snapshot: { enabled: false, rolloutBps: 0, rules: [] },
    },
];
