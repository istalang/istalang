/**
 * A progress bar's view: its label with the percentage at its end, a thin bar in its tone filled to
 * the percentage (whole past 100), or a segment in its middle while indeterminate (track.tsx).
 */

import { ProgressBar } from 'react-aria-components';
import { uiOf } from '../../kit/ui.ts';
import { toneColours } from '../../values/tone/tone.ts';
import { Track, WHOLE } from '../track.tsx';
import { progress } from './progress.schema.ts';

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
        valueLabel={percent === null ? undefined : `${percent}%`}
      >
        {label === null && percent === null ? null : (
          <div className="flex justify-between gap-2 text-sm">
            <span className="font-medium text-ink-1">{label}</span>
            {percent === null ? null : (
              <span className="text-ink-2 tabular-nums">{`${percent}%`}</span>
            )}
          </div>
        )}
        <Track fill={toneColours[tone._type].fill} percent={percent} />
      </ProgressBar>
    );
  },
  text: ({ value, label }) =>
    [label, value === null ? '…' : `${value}%`].filter((part) => part !== null).join(' '),
});
