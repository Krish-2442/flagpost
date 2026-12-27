import { useRef } from 'react';
import type { KeyboardEvent } from 'react';

import type { Evaluation, UserContext } from '../../../shared/flag-types.ts';

const COLUMNS = 20;

interface UserGridProps {
    users: UserContext[];
    evaluations: Evaluation[];
    selectedIndex: number;
    onSelect: (index: number) => void;
}

function nextIndex(key: string, index: number): number {
    switch (key) {
        case 'ArrowLeft':
            return index - 1;
        case 'ArrowRight':
            return index + 1;
        case 'ArrowUp':
            return index - COLUMNS;
        case 'ArrowDown':
            return index + COLUMNS;
        default:
            return index;
    }
}

function UserGrid({ users, evaluations, selectedIndex, onSelect }: UserGridProps) {
    const gridRef = useRef<HTMLDivElement>(null);

    function handleKeyDown(event: KeyboardEvent) {
        const next = nextIndex(event.key, selectedIndex);
        if (next === selectedIndex || next < 0 || next >= users.length) {
            return;
        }
        event.preventDefault();
        onSelect(next);
        gridRef.current?.querySelectorAll('button')[next]?.focus();
    }

    return (
        <div
            ref={gridRef}
            role="group"
            aria-label="Simulated users. Use the arrow keys to move between them."
            onKeyDown={handleKeyDown}
            className="grid grid-cols-20"
        >
            {users.map((user, index) => {
                const evaluation = evaluations[index];
                if (!evaluation) {
                    return null;
                }
                const selected = index === selectedIndex;
                return (
                    <button
                        key={user.key}
                        type="button"
                        tabIndex={selected ? 0 : -1}
                        aria-pressed={selected}
                        aria-label={`${user.key}, ${evaluation.enabled ? 'on' : 'off'}`}
                        onClick={() => onSelect(index)}
                        className={`grid aspect-square place-items-center rounded-sm ${selected ? 'ring-1 ring-text-secondary' : ''}`}
                    >
                        <span
                            className="dot"
                            data-reason={evaluation.reason}
                            data-enabled={evaluation.enabled}
                        />
                    </button>
                );
            })}
        </div>
    );
}

export default UserGrid;
