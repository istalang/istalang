/** Text's view: plain text in its size, tone and weight, clamped to `lines` with the whole of it in
 * the kit's tooltip. */

import { stepOf } from '../../kit/steps.ts';
import { uiOf } from '../../kit/ui.ts';
import { TooltipFrame } from '../../overlays/tooltip-frame.tsx';
import { textAligns } from '../../values/align/align.ts';
import { toneColours } from '../../values/tone/tone.ts';
import { text } from './text.schema.ts';

const clamps = ['line-clamp-1', 'line-clamp-2', 'line-clamp-3'] as const;

export const textUi = uiOf(text, {
  view: ({ text: shown, size, tone, muted, strong, lines, align: aligned }) => {
    const paragraph = (
      <p
        className={[
          size._type === 'Sm' ? 'text-row' : 'text-body',
          'wrap-break-word',
          muted ? 'text-ink-2' : toneColours[tone._type].text,
          strong ? 'font-semibold' : '',
          lines === null ? '' : stepOf(clamps, lines),
          // Start is where text lines up anyway: left unset, a text follows its box (a table's end
          // column) instead of overriding it.
          aligned._type === 'Start' ? '' : textAligns[aligned._type],
        ].join(' ')}
      >
        {shown}
      </p>
    );
    return lines === null ? paragraph : <TooltipFrame content={shown}>{paragraph}</TooltipFrame>;
  },
  text: ({ text: shown }) => shown,
});
