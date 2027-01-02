import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import type { SyntheticEvent } from 'react';

import { login, register, startDemo } from '../api/client.ts';
import type { Session } from '../api/client.ts';
import TextField from '../components/TextField.tsx';

interface LoginPageProps {
    serverReady: boolean;
    sessionExpired: boolean;
    onSignedIn: (session: Session) => void;
}

function LoginPage({ serverReady, sessionExpired, onSignedIn }: LoginPageProps) {
    const [mode, setMode] = useState<'login' | 'register'>('login');
    const [workspaceName, setWorkspaceName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');

    const registering = mode === 'register';
    const demo = useMutation({ mutationFn: startDemo, onSuccess: onSignedIn });
    const account = useMutation({
        mutationFn: () =>
            registering ? register({ workspaceName, email, password }) : login({ email, password }),
        onSuccess: onSignedIn,
    });

    const disabled = !serverReady || demo.isPending || account.isPending;
    const submitLabel = registering ? 'Create workspace' : 'Sign in';

    function handleSubmit(event: SyntheticEvent) {
        event.preventDefault();
        demo.reset();
        account.mutate();
    }

    function handleDemo() {
        account.reset();
        demo.mutate();
    }

    function switchMode() {
        account.reset();
        setMode(registering ? 'login' : 'register');
    }

    return (
        <main className="mx-auto w-full max-w-sm px-4 py-12 sm:py-20">
            {sessionExpired && (
                <p
                    role="status"
                    className="mb-6 rounded-md border border-border bg-surface px-3 py-2 text-sm text-text-secondary"
                >
                    Your session ended. Sign in again to continue.
                </p>
            )}

            <h1 className="text-2xl font-semibold tracking-tight">
                Feature flags you can check user by user
            </h1>
            <p className="mt-2 text-sm text-text-secondary">
                Roll out features by percentage or rules. Your app reads saved changes via API or
                SDK without a new deploy.
            </p>

            <button
                type="button"
                onClick={handleDemo}
                disabled={disabled}
                className="mt-6 w-full rounded-md bg-accent px-3 py-2.5 text-sm font-medium text-on-accent disabled:opacity-60"
            >
                {demo.isPending ? 'Setting up your workspace...' : 'Try live demo'}
            </button>
            <p className="mt-2 text-xs text-muted">
                No account needed. You get a temporary private workspace, cleaned up after 24 hours.
            </p>
            {demo.isError && (
                <p role="alert" className="mt-2 text-sm text-danger-text">
                    {demo.error.message}
                </p>
            )}

            <form onSubmit={handleSubmit} className="mt-8 border-t border-border pt-8">
                <h2 className="text-base font-semibold">
                    {registering ? 'Create a workspace' : 'Sign in'}
                </h2>
                <div className="mt-4 space-y-4">
                    {registering && (
                        <TextField
                            label="Workspace name"
                            value={workspaceName}
                            onChange={(event) => setWorkspaceName(event.target.value)}
                            maxLength={80}
                            autoComplete="organization"
                            required
                        />
                    )}
                    <TextField
                        label="Email"
                        type="email"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        maxLength={254}
                        autoComplete="email"
                        required
                    />
                    <TextField
                        label="Password"
                        type="password"
                        hint={registering ? 'At least 8 characters.' : undefined}
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        minLength={registering ? 8 : undefined}
                        maxLength={128}
                        autoComplete={registering ? 'new-password' : 'current-password'}
                        required
                    />
                </div>

                {account.isError && (
                    <p role="alert" className="mt-4 text-sm text-danger-text">
                        {account.error.message}
                    </p>
                )}

                <button
                    type="submit"
                    disabled={disabled}
                    className="mt-6 w-full rounded-md border border-border-input bg-surface-raised px-3 py-2 text-sm font-medium text-text hover:border-border-input-hover disabled:opacity-60"
                >
                    {account.isPending ? 'Please wait...' : submitLabel}
                </button>
            </form>

            <p className="mt-4 text-sm text-text-secondary">
                {registering ? 'Already have an account?' : 'New to Flagpost?'}{' '}
                <button
                    type="button"
                    onClick={switchMode}
                    className="font-medium text-accent-text hover:underline"
                >
                    {registering ? 'Sign in' : 'Create a workspace'}
                </button>
            </p>
        </main>
    );
}

export default LoginPage;
