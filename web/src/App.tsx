import { useQueryClient } from '@tanstack/react-query';
import { LogOut } from 'lucide-react';
import { useEffect, useState } from 'react';

import { getSession, SESSION_EXPIRED_EVENT, setSession } from './api/client.ts';
import type { Session } from './api/client.ts';
import ThemeToggle from './components/ThemeToggle.tsx';
import WakeBanner from './components/WakeBanner.tsx';
import { useServerWake } from './hooks/useServerWake.ts';
import DashboardPage from './pages/DashboardPage.tsx';
import FlagPage from './pages/FlagPage.tsx';
import LoginPage from './pages/LoginPage.tsx';

function App() {
    const queryClient = useQueryClient();
    const server = useServerWake();
    const [signedIn, setSignedIn] = useState(() => getSession() !== null);
    const [sessionExpired, setSessionExpired] = useState(false);
    const [selectedFlagKey, setSelectedFlagKey] = useState<string | null>(null);
    const serverReady = server.status === 'ready';

    useEffect(() => {
        function handleSessionExpired() {
            setSession(null);
            queryClient.clear();
            setSignedIn(false);
            setSelectedFlagKey(null);
            setSessionExpired(true);
        }

        window.addEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
        return () => window.removeEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
    }, [queryClient]);

    function handleSignedIn(session: Session) {
        setSession(session);
        setSessionExpired(false);
        setSignedIn(true);
    }

    function handleSignOut() {
        setSession(null);
        // Cached flags belong to this workspace and must not show for the next user.
        queryClient.clear();
        setSignedIn(false);
        setSelectedFlagKey(null);
    }

    return (
        <div className="min-h-screen bg-bg text-text">
            <WakeBanner status={server.status} onRetry={server.retry} />
            <header className="border-b border-border bg-surface">
                <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3">
                    <span className="font-semibold tracking-tight">Flagpost</span>
                    <div className="flex items-center gap-3">
                        <ThemeToggle />
                        {signedIn && (
                            <button
                                type="button"
                                onClick={handleSignOut}
                                className="flex items-center gap-1.5 text-sm text-text-secondary hover:text-text"
                            >
                                <LogOut aria-hidden="true" className="size-4" />
                                Sign out
                            </button>
                        )}
                    </div>
                </div>
            </header>
            {!signedIn && (
                <LoginPage
                    serverReady={serverReady}
                    sessionExpired={sessionExpired}
                    onSignedIn={handleSignedIn}
                />
            )}
            {signedIn && selectedFlagKey === null && (
                <DashboardPage serverReady={serverReady} onOpenFlag={setSelectedFlagKey} />
            )}
            {signedIn && selectedFlagKey !== null && (
                <FlagPage flagKey={selectedFlagKey} onBack={() => setSelectedFlagKey(null)} />
            )}
        </div>
    );
}

export default App;
