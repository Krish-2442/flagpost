import { X } from 'lucide-react';

interface QuickstartGuideProps {
    isDemo: boolean;
    onClose: () => void;
}

function QuickstartGuide({ isDemo, onClose }: QuickstartGuideProps) {
    const steps = [
        {
            title: 'What Flagpost is',
            text: 'A live control plane for feature flags: your apps ask its API or SDK what is on, so you change features without redeploying.',
        },
        {
            title: 'Preview, then save',
            text: isDemo
                ? 'Open new-checkout in development. Set Rollout to 25%, watch the 400-user grid update, then select Save changes.'
                : 'Open a flag in development, adjust Rollout or rules to preview the 400-user grid, then select Save changes.',
        },
        {
            title: 'Verify from a real client',
            text: isDemo
                ? 'Under Test a user, select Test user (or run the cURL below) for priya. Set Rollout to 100%, save, and run it again — off flips to on.'
                : 'Open a flag, run Test user or the cURL under Connect your app, then save a change and run it again to compare the live response.',
        },
        {
            title: 'Test the safety rails',
            text: 'Duplicate this tab and edit both before saving either to trigger a 412 conflict, or try Kill switch and Restore in History.',
        },
    ];

    return (
        <aside
            id="quickstart-guide"
            aria-labelledby="quickstart-title"
            className="mx-auto w-full max-w-5xl px-4 pt-4"
        >
            <div className="rounded-lg border border-border bg-surface p-4">
                <div className="flex items-center justify-between gap-3">
                    <h2 id="quickstart-title" className="font-semibold">
                        Quickstart
                    </h2>
                    <button
                        type="button"
                        aria-label="Close guide"
                        onClick={onClose}
                        className="rounded p-1 text-muted hover:text-text"
                    >
                        <X aria-hidden="true" className="size-4" />
                    </button>
                </div>
                <ol className="mt-3 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
                    {steps.map((step, index) => (
                        <li key={step.title} className="flex gap-3">
                            <span aria-hidden="true" className="font-mono text-muted">
                                {index + 1}
                            </span>
                            <span>
                                <span className="block font-medium">{step.title}</span>
                                <span className="text-text-secondary">{step.text}</span>
                            </span>
                        </li>
                    ))}
                </ol>
            </div>
        </aside>
    );
}

export default QuickstartGuide;
