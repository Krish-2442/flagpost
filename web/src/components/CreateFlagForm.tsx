import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { SyntheticEvent } from 'react';

import { ApiError, createFlag } from '../api/client.ts';
import TextField from './TextField.tsx';

const FLAG_KEY_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

interface CreateFlagFormProps {
    onClose: () => void;
}

function CreateFlagForm({ onClose }: CreateFlagFormProps) {
    const queryClient = useQueryClient();
    const [key, setKey] = useState('');
    const [description, setDescription] = useState('');
    const [keyError, setKeyError] = useState<string | null>(null);

    const mutation = useMutation({
        mutationFn: createFlag,
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: ['flags'] });
            onClose();
        },
        onError: (error) => {
            if (error instanceof ApiError && error.status === 409) {
                setKeyError(error.message);
            }
        },
    });

    function clearErrors() {
        setKeyError(null);
        if (mutation.isError) {
            mutation.reset();
        }
    }

    function handleSubmit(event: SyntheticEvent) {
        event.preventDefault();
        if (!FLAG_KEY_PATTERN.test(key)) {
            setKeyError('Use lowercase letters, digits and dashes. Start with a letter or digit.');
            return;
        }
        mutation.mutate({ key, description });
    }

    return (
        <form
            onSubmit={handleSubmit}
            noValidate
            aria-label="New flag"
            className="mt-6 rounded-lg border border-border bg-surface p-4"
        >
            <div className="grid gap-4 sm:grid-cols-2">
                <TextField
                    label="Key"
                    hint="Used in code. It cannot be changed later."
                    error={keyError}
                    value={key}
                    onChange={(event) => {
                        setKey(event.target.value);
                        clearErrors();
                    }}
                    maxLength={64}
                    placeholder="new-checkout"
                    autoFocus
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    className="font-mono"
                />
                <TextField
                    label="Description (optional)"
                    value={description}
                    onChange={(event) => {
                        setDescription(event.target.value);
                        clearErrors();
                    }}
                    maxLength={280}
                    placeholder="What does this flag control?"
                    autoComplete="off"
                />
            </div>

            {mutation.isError && !keyError && (
                <p role="alert" className="mt-4 text-sm text-danger-text">
                    {mutation.error.message}
                </p>
            )}

            <div className="mt-4 flex items-center gap-2">
                <button
                    type="submit"
                    disabled={mutation.isPending}
                    className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-on-accent disabled:opacity-60"
                >
                    {mutation.isPending ? 'Creating...' : 'Create flag'}
                </button>
                <button
                    type="button"
                    onClick={onClose}
                    className="rounded-md px-3 py-2 text-sm text-text-secondary hover:text-text"
                >
                    Cancel
                </button>
            </div>
        </form>
    );
}

export default CreateFlagForm;
