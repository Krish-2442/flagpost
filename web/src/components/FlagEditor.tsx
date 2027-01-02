import { useMemo, useState } from 'react';

import { ApiError, getSession } from '../api/client.ts';
import type { FlagConfig, Role } from '../api/client.ts';
import type { FlagSnapshot } from '../../../shared/flag-types.ts';
import { useEnvironmentStream } from '../hooks/useEnvironmentStream.ts';
import { useFlagConfig } from '../hooks/useFlagConfig.ts';
import { cleanSnapshot, findRuleProblem } from '../lib/flagDraft.ts';
import { primaryButtonClass, secondaryButtonClass } from '../lib/styles.ts';
import AuditTable from './AuditTable.tsx';
import ConflictBanner from './ConflictBanner.tsx';
import CustomUserTester from './CustomUserTester.tsx';
import LiveStrip from './LiveStrip.tsx';
import RolloutSlider from './RolloutSlider.tsx';
import RuleEditor from './RuleEditor.tsx';
import SdkKeysPanel from './SdkKeysPanel.tsx';
import Simulator from './Simulator.tsx';

interface Edit {
    snapshot: FlagSnapshot;
    baseVersion: number;
}

interface FlagEditorProps {
    flagKey: string;
    environment: { id: string; key: string };
    role: Role;
    onEditingChange: (editing: boolean) => void;
}

function isConflict(error: Error | null): boolean {
    return error instanceof ApiError && error.code === 'VERSION_CONFLICT';
}

function toSnapshot(config: FlagConfig): FlagSnapshot {
    return { enabled: config.enabled, rolloutBps: config.rolloutBps, rules: config.rules };
}

function FlagEditor({ flagKey, environment, role, onEditingChange }: FlagEditorProps) {
    const stream = useEnvironmentStream(environment.id);
    const { query, save, kill, rollback } = useFlagConfig(flagKey, environment.id);
    const [edit, setEdit] = useState<Edit | null>(null);
    // Whether the flag was on when this edit or restore started, so a conflict can report a kill.
    const [startedOn, setStartedOn] = useState(false);

    const liveSnapshot = query.data;
    const previewSnapshot = useMemo(
        () => (edit ? cleanSnapshot(edit.snapshot) : liveSnapshot),
        [edit, liveSnapshot],
    );

    const loadError = query.error ?? stream.query.error;
    if (!query.data || !stream.query.data) {
        return (
            <p
                role={loadError ? 'alert' : 'status'}
                className={`mt-6 text-sm ${loadError ? 'text-danger-text' : 'text-muted'}`}
            >
                {loadError ? loadError.message : 'Loading flag...'}
            </p>
        );
    }

    const config = query.data;
    const shown = edit?.snapshot ?? toSnapshot(config);
    const isProduction = environment.key === 'production';
    const canEdit = role !== 'VIEWER';
    const busy = save.isPending || kill.isPending || rollback.isPending;
    const conflict = isConflict(save.error) || isConflict(rollback.error);
    const writeError = save.error ?? kill.error ?? rollback.error;
    const ruleProblem = edit && previewSnapshot ? findRuleProblem(previewSnapshot.rules) : null;

    function changeEdit(next: Edit | null) {
        setEdit(next);
        onEditingChange(next !== null);
    }

    function clearErrors() {
        save.reset();
        kill.reset();
        rollback.reset();
    }

    function updateSnapshot(changes: Partial<FlagSnapshot>) {
        if (!edit) {
            setStartedOn(config.enabled);
        }
        changeEdit({
            snapshot: { ...shown, ...changes },
            baseVersion: edit?.baseVersion ?? config.version,
        });
    }

    function handleSave() {
        if (!edit) {
            return;
        }
        clearErrors();
        save.mutate(
            { snapshot: cleanSnapshot(edit.snapshot), version: edit.baseVersion },
            { onSuccess: () => changeEdit(null) },
        );
    }

    function handleKill() {
        clearErrors();
        kill.mutate(undefined, { onSuccess: () => changeEdit(null) });
    }

    function handleRestore(auditEventId: string) {
        clearErrors();
        setStartedOn(config.enabled);
        rollback.mutate({ auditEventId, version: config.version });
    }

    async function resolveConflict(keepEdits: boolean) {
        const latest = await query.refetch();
        if (!latest.data || latest.error) {
            return;
        }
        clearErrors();
        setStartedOn(latest.data.enabled);
        changeEdit(keepEdits && edit ? { ...edit, baseVersion: latest.data.version } : null);
    }

    return (
        <>
            {isProduction && (
                <p className="mt-4 rounded-md bg-warn-soft px-4 py-2.5 text-sm">
                    You are changing production. Saved changes reach real users right away.
                </p>
            )}
            <LiveStrip
                status={stream.status}
                cached={stream.query.data}
                checking={stream.query.isFetching}
                onCheck={() => void stream.query.refetch()}
            />
            {conflict && (
                <ConflictBanner
                    editing={edit !== null}
                    turnedOff={startedOn && !config.enabled}
                    onLoadLatest={() => void resolveConflict(false)}
                    onKeepEdits={() => void resolveConflict(true)}
                />
            )}
            {writeError && !conflict && (
                <p role="alert" className="mt-4 text-sm text-danger-text">
                    {writeError.message}
                </p>
            )}

            <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
                <section className="min-w-0 rounded-lg border border-border bg-surface p-4">
                    <div className="flex items-center justify-between gap-3">
                        <h2 className="font-semibold">Settings</h2>
                        {canEdit && (
                            <button
                                type="button"
                                disabled={busy || !config.enabled}
                                onClick={handleKill}
                                className="rounded-md bg-danger px-3 py-1.5 text-sm font-medium text-on-danger disabled:opacity-50"
                            >
                                Kill switch
                            </button>
                        )}
                    </div>
                    {canEdit && (
                        <p className="mt-2 text-xs text-muted">
                            Flag is on applies when you save. Kill switch turns the saved flag off
                            right away and keeps your rollout and rules.
                        </p>
                    )}
                    <fieldset disabled={!canEdit || busy} className="mt-4 min-w-0 space-y-6">
                        <label className="flex items-center gap-2 text-sm font-medium">
                            <input
                                type="checkbox"
                                checked={shown.enabled}
                                onChange={(event) =>
                                    updateSnapshot({ enabled: event.target.checked })
                                }
                                className="size-4 accent-accent"
                            />
                            Flag is on
                        </label>
                        <RolloutSlider
                            rolloutBps={shown.rolloutBps}
                            onChange={(rolloutBps) => updateSnapshot({ rolloutBps })}
                        />
                        <RuleEditor
                            rules={shown.rules}
                            onChange={(rules) => updateSnapshot({ rules })}
                        />
                    </fieldset>
                    {canEdit && (
                        <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-border pt-4">
                            <button
                                type="button"
                                disabled={!edit || busy || conflict || ruleProblem !== null}
                                onClick={handleSave}
                                className={primaryButtonClass}
                            >
                                {isProduction ? 'Save to production' : 'Save changes'}
                            </button>
                            {edit && (
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => {
                                        clearErrors();
                                        changeEdit(null);
                                    }}
                                    className={secondaryButtonClass}
                                >
                                    Discard
                                </button>
                            )}
                            <span className="text-sm text-text-secondary">
                                {ruleProblem ??
                                    `Version ${edit ? edit.baseVersion : config.version}${edit ? ', unsaved edits' : ''}`}
                            </span>
                        </div>
                    )}
                </section>
                <Simulator flagKey={flagKey} snapshot={previewSnapshot} editing={edit !== null} />
            </div>

            <CustomUserTester
                flagKey={flagKey}
                environmentId={environment.id}
                snapshot={liveSnapshot}
                initialClientKey={isProduction ? '' : (getSession()?.clientKey ?? '')}
                canCreateKey={role === 'ADMIN'}
            />
            <AuditTable
                flagKey={flagKey}
                environmentId={environment.id}
                currentVersion={config.version}
                canRestore={canEdit}
                restoreDisabled={busy || edit !== null}
                onRestore={handleRestore}
            />
            {role === 'ADMIN' && (
                <SdkKeysPanel environmentId={environment.id} environmentKey={environment.key} />
            )}
        </>
    );
}

export default FlagEditor;
