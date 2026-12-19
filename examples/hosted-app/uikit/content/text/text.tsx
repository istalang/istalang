/** Text's view: plain text in its size, tone and weight, clamped to `lines` with the whole of it as
 * its title. */

import { stepOf } from '../../kit/steps.ts';
import { uiOf } from '../../kit/ui.ts';
import { textAligns } from '../../values/align/align.ts';
import { toneColours } from '../../values/tone/tone.ts';
import { text } from './text.schema.ts';

const clamps = ['line-clamp-1', 'line-clamp-2', 'line-clamp-3'] as const;

export const textUi = uiOf(text, {
  view: ({ text: shown, size, tone, muted, strong, lines, align: aligned }) => (
    <p
      className={[
        size._type === 'Sm' ? 'text-sm' : 'text-base',
        muted ? 'text-ink-2' : toneColours[tone._type].text,
        strong ? 'font-semibold' : '',
        lines === null ? '' : stepOf(clamps, lines),
        textAligns[aligned._type],
      ].join(' ')}
      title={lines === null ? undefined : shown}
    >
      {shown}
    </p>
  ),
  text: ({ text: shown }) => shown,
});
