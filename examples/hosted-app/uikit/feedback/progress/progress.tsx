/**
 * A progress bar's view: its label with the percentage at its end, a thin bar in its tone filled to
 * the percentage (whole past 100), or pulsing while indeterminate. `Track` is the one bar the kit
 * draws, Steps' compact bar too.
 */

import { ProgressBar } from 'react-aria-components';
import { uiOf } from '../../kit/ui.ts';
import { toneColours } from '../../values/tone/tone.ts';
import { progress } from './progress.schema.ts';

/** A whole bar, in percent. */
export const WHOLE = 100;

/** A thin bar filled to `percent` (clamped to 0–100) in `fill`, or pulsing at a third when unknown. */
export function Track({
  percent,
  fill,
}: {
  readonly percent: number | null;
  readonly fill: string;
}) {
  const filled = percent === null ? null : Math.min(Math.max(percent, 0), WHOLE);
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-surface-container">
      <div
        className={`h-full rounded-full ${fill} ${filled === null ? 'w-1/3 animate-pulse' : ''}`}
        style={filled === null ? undefined : { width: `${filled}%` }}
      />
    </div>
  );
}

export const progressUi = uiOf(progress, {
  view: ({ value, label, tone }) => {
    const percent = value === null ? null : Number(value);
    return (
      <ProgressBar
        aria-label={label ?? 'Progress'}
        className="flex flex-col gap-1.5"
        isIndeterminate={percent === null}
        maxValue={Math.max(WHOLE, percent ?? 0)}
        value={percent ?? 0}
      >
        {label === null && percent === null ? null : (
          <div className="flex justify-between gap-2 text-ink-2 text-sm">
            <span>{label}</span>
            {percent === null ? null : <span className="tabular-nums">{`${percent}%`}</span>}
          </div>
        )}
        <Track fill={toneColours[tone._type].fill} percent={percent} />
      </ProgressBar>
    );
  },
  text: ({ value, label }) =>
    [label, value === null ? '…' : `${value}%`].filter((part) => part !== null).join(' '),
});
