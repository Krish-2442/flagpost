import { useId } from 'react';
import type { ComponentProps } from 'react';

interface TextFieldProps extends ComponentProps<'input'> {
    label: string;
    hint?: string;
    error?: string | null;
}

function TextField({ label, hint, error, className = '', ...inputProps }: TextFieldProps) {
    const id = useId();
    const note = error ?? hint;
    const borderClass = error
        ? 'border-danger-text'
        : 'border-border-input hover:border-border-input-hover focus-visible:border-focus';

    return (
        <div>
            <label htmlFor={id} className="block text-sm font-medium text-text-secondary">
                {label}
            </label>
            <input
                {...inputProps}
                id={id}
                aria-invalid={error ? true : undefined}
                aria-describedby={note ? `${id}-note` : undefined}
                className={`mt-1.5 w-full rounded-md border bg-surface-raised px-3 py-2 text-sm text-text placeholder:text-muted ${borderClass} ${className}`}
            />
            {note && (
                <p
                    id={`${id}-note`}
                    className={`mt-1.5 text-xs ${error ? 'text-danger-text' : 'text-muted'}`}
                >
                    {note}
                </p>
            )}
        </div>
    );
}

export default TextField;
