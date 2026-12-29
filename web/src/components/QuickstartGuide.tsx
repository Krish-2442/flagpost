import { X } from 'lucide-react';

const STEPS = [
    {
        title: 'What Flagpost is',
        text: 'A live control plane for feature flags: your apps ask its API or SDK what is on, so you change features without redeploying.',
    },
    {
        title: 'Preview, then save',
        text: 'Change the rollout or rules, check who gets it in the user grid, then save to create a new version and a history entry.',
    },
    {
        title: 'Test the safety rails',
        text: 'Duplicate this tab and save in both to hit the 412 conflict guard, use Kill switch to stop a flag at once, or Restore an earlier version from History.',
    },
    {
        title: 'Verify from a real client',
        text: 'Open a flag, run the cURL command under Connect your app in a terminal, then save a change and run it again to see the new answer.',
    },
];

interface QuickstartGuideProps {
    onClose: () => void;
}

function QuickstartGuide({ onClose }: QuickstartGuideProps) {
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
                    {STEPS.map((step, index) => (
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
