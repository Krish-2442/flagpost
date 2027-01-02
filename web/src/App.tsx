import { useQueryClient } from '@tanstack/react-query';
import { CircleHelp, LogOut } from 'lucide-react';
import { useEffect, useState } from 'react';

import { getSession, SESSION_EXPIRED_EVENT, setSession } from './api/client.ts';
import type { Session } from './api/client.ts';
import QuickstartGuide from './components/QuickstartGuide.tsx';
import ThemeToggle from './components/ThemeToggle.tsx';
import WakeBanner from './components/WakeBanner.tsx';
import { useGuide } from './hooks/useGuide.ts';
import { useServerWake } from './hooks/useServerWake.ts';
import DashboardPage from './pages/DashboardPage.tsx';
import FlagPage from './pages/FlagPage.tsx';
import LoginPage from './pages/LoginPage.tsx';

const FLAG_HASH_PATTERN = /^#\/flags\/([a-z0-9-]+)$/;

function readFlagKeyFromHash(): string | null {
    return window.location.hash.match(FLAG_HASH_PATTERN)?.[1] ?? null;
}

function openFlag(flagKey: string) {
    window.location.hash = `/flags/${flagKey}`;
}

function openFlagList() {
    window.location.hash = '/';
}

function App() {
    const queryClient = useQueryClient();
    const server = useServerWake();
    const guide = useGuide();
    const { reset: resetGuide } = guide;
    const [signedIn, setSignedIn] = useState(() => getSession() !== null);
    const [sessionExpired, setSessionExpired] = useState(false);
    const [selectedFlagKey, setSelectedFlagKey] = useState(readFlagKeyFromHash);
    const serverReady = server.status === 'ready';

    // The open flag lives in the URL hash, so Back, Forward and Refresh keep the right page.
    useEffect(() => {
        function handleHashChange() {
            setSelectedFlagKey(readFlagKeyFromHash());
        }

        window.addEventListener('hashchange', handleHashChange);
        return () => window.removeEventListener('hashchange', handleHashChange);
    }, []);

    useEffect(() => {
        function handleSessionExpired() {
            setSession(null);
            resetGuide();
            queryClient.clear();
            setSignedIn(false);
            openFlagList();
            setSessionExpired(true);
        }

        window.addEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
        return () => window.removeEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
    }, [queryClient, resetGuide]);

    function handleSignedIn(session: Session) {
        setSession(session);
        setSessionExpired(false);
        setSignedIn(true);
        guide.openForDemo(session);
    }

    function handleSignOut() {
        setSession(null);
        resetGuide();
        // Cached flags belong to this workspace and must not show for the next user.
        queryClient.clear();
        setSignedIn(false);
        openFlagList();
    }

    return (
        <div className="min-h-screen bg-bg text-text">
            <WakeBanner status={server.status} onRetry={server.retry} />
            <header className="border-b border-border bg-surface">
                <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3">
                    <span className="font-semibold tracking-tight">Flagpost</span>
                    <div className="flex items-center gap-3">
                        <button
                            type="button"
                            aria-expanded={guide.open}
                            aria-controls={guide.open ? 'quickstart-guide' : undefined}
                            onClick={guide.toggle}
                            className="flex items-center gap-1.5 text-sm text-text-secondary hover:text-text"
                        >
                            <CircleHelp aria-hidden="true" className="size-4" />
                            Guide
                        </button>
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
            {guide.open && (
                <QuickstartGuide isDemo={Boolean(getSession()?.clientKey)} onClose={guide.close} />
            )}
            {!signedIn && (
                <LoginPage
                    serverReady={serverReady}
                    sessionExpired={sessionExpired}
                    onSignedIn={handleSignedIn}
                />
            )}
            {signedIn && selectedFlagKey === null && (
                <DashboardPage serverReady={serverReady} onOpenFlag={openFlag} />
            )}
            {signedIn && selectedFlagKey !== null && (
                <FlagPage
                    key={selectedFlagKey}
                    flagKey={selectedFlagKey}
                    serverReady={serverReady}
                    onBack={openFlagList}
                />
            )}
        </div>
    );
}

export default App;
