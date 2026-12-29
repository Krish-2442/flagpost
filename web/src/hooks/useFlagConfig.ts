import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { getFlagConfig, killFlag, rollbackFlag, saveFlagConfig } from '../api/client.ts';
import type { FlagConfig } from '../api/client.ts';
import type { FlagSnapshot } from '../../../shared/flag-types.ts';
import { refreshEnvironment } from './useEnvironmentStream.ts';

interface SaveInput {
    snapshot: FlagSnapshot;
    version: number;
}

interface RollbackInput {
    auditEventId: string;
    version: number;
}

export function useFlagConfig(flagKey: string, environmentId: string) {
    const queryClient = useQueryClient();
    const queryKey = ['flag-config', environmentId, flagKey];

    function handleWritten(config: FlagConfig) {
        // A newer config can arrive through the stream before this response does.
        queryClient.setQueryData<FlagConfig>(queryKey, (current) =>
            current && current.version > config.version ? current : config,
        );
        refreshEnvironment(queryClient, environmentId);
    }

    // The conflict banner describes the latest config, so reload it when a write is rejected.
    function handleRejected() {
        void queryClient.invalidateQueries({ queryKey });
    }

    const query = useQuery({ queryKey, queryFn: () => getFlagConfig(flagKey, environmentId) });

    const save = useMutation({
        mutationFn: (input: SaveInput) =>
            saveFlagConfig(flagKey, environmentId, input.snapshot, input.version),
        onSuccess: handleWritten,
        onError: handleRejected,
    });
    const kill = useMutation({
        mutationFn: () => killFlag(flagKey, environmentId),
        onSuccess: handleWritten,
    });
    const rollback = useMutation({
        mutationFn: (input: RollbackInput) =>
            rollbackFlag(flagKey, environmentId, input.auditEventId, input.version),
        onSuccess: handleWritten,
        onError: handleRejected,
    });

    return { query, save, kill, rollback };
}
