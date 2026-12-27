import { inputClass } from '../lib/styles.ts';

interface RolloutSliderProps {
    rolloutBps: number;
    onChange: (rolloutBps: number) => void;
}

function RolloutSlider({ rolloutBps, onChange }: RolloutSliderProps) {
    function handlePercentChange(percent: number) {
        const bps = Number.isFinite(percent) ? Math.round(percent * 100) : 0;
        onChange(Math.min(Math.max(bps, 0), 10_000));
    }

    return (
        <div>
            <div className="flex items-center justify-between gap-3">
                <label htmlFor="rollout" className="text-sm font-medium">
                    Rollout
                </label>
                <span className="flex items-center gap-1.5 text-sm">
                    <input
                        type="number"
                        aria-label="Rollout percentage"
                        min={0}
                        max={100}
                        step={0.01}
                        value={rolloutBps / 100}
                        onFocus={(event) => event.target.select()}
                        onChange={(event) => handlePercentChange(event.target.valueAsNumber)}
                        className={`${inputClass} w-20 text-right font-mono`}
                    />
                    %
                </span>
            </div>
            <input
                id="rollout"
                type="range"
                min={0}
                max={10_000}
                step={100}
                value={rolloutBps}
                aria-valuetext={`${rolloutBps / 100}%`}
                onChange={(event) => onChange(event.target.valueAsNumber)}
                className="mt-3 w-full accent-accent"
            />
            <p className="mt-1 text-xs text-muted">
                Applies to users that no rule matches. Raising it only adds users.
            </p>
        </div>
    );
}

export default RolloutSlider;
