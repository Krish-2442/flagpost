import { TriangleAlert } from 'lucide-react';

import { secondaryButtonClass } from '../lib/styles.ts';

interface ConflictBannerProps {
    editing: boolean;
    onLoadLatest: () => void;
    onKeepEdits: () => void;
}

function ConflictBanner({ editing, onLoadLatest, onKeepEdits }: ConflictBannerProps) {
    return (
        <div role="alert" className="mt-4 rounded-lg border border-warn bg-warn-soft p-4 text-sm">
            <p className="flex items-center gap-2 font-medium">
                <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
                Someone else changed this flag first
            </p>
            <p className="mt-1">
                Nothing was overwritten.{' '}
                {editing
                    ? 'Load the latest version, or keep your edits and save again to replace it.'
                    : 'Load the latest version, then restore again if you still need to.'}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={onLoadLatest} className={secondaryButtonClass}>
                    Load latest
                </button>
                {editing && (
                    <button type="button" onClick={onKeepEdits} className={secondaryButtonClass}>
                        Keep my edits
                    </button>
                )}
            </div>
        </div>
    );
}

export default ConflictBanner;
