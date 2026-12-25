import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './index.css';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { ApiError } from './api/client.ts';
import App from './App.tsx';

const MAX_RETRIES = 3;

// A 4xx answer will not change on retry; only outages and 5xx are worth repeating.
function shouldRetry(failureCount: number, error: Error): boolean {
    if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
        return false;
    }
    return failureCount < MAX_RETRIES;
}

const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            retry: shouldRetry,
            refetchOnWindowFocus: false,
        },
    },
});

const rootElement = document.getElementById('root');
if (!rootElement) {
    throw new Error('Root element #root is missing from index.html');
}

createRoot(rootElement).render(
    <StrictMode>
        <QueryClientProvider client={queryClient}>
            <App />
        </QueryClientProvider>
    </StrictMode>,
);
