/** Text's view: plain text in its size, tone and weight, clamped to `lines` with the whole of it as
 * its title. */

import type { z } from 'zod';
import { uiOf } from '../../kit/ui.ts';
import type { align } from '../../values/align/align.schema.ts';
import type { ToneName } from '../../values/tone/tone.ts';
import { text } from './text.schema.ts';

const tones: Readonly<Record<ToneName, string>> = {
  Neutral: 'text-slate-900',
  Info: 'text-sky-800',
  Success: 'text-emerald-800',
  Warning: 'text-amber-800',
  Danger: 'text-rose-700',
};

const aligns: Readonly<Record<z.output<typeof align>['_type'], string>> = {
  Start: 'text-start',
  Center: 'text-center',
  End: 'text-end',
  Stretch: 'text-justify',
  Baseline: 'text-start',
};

const clamps = ['', 'line-clamp-1', 'line-clamp-2', 'line-clamp-3'];

export const textUi = uiOf(text, {
  view: ({ text: shown, size, tone, muted, strong, lines, align: aligned }) => (
    <p
      className={[
        size._type === 'Sm' ? 'text-xs' : 'text-sm',
        muted ? 'text-slate-500' : tones[tone._type],
        strong ? 'font-semibold' : '',
        lines === null ? '' : (clamps[Number(lines)] ?? 'line-clamp-3'),
        aligns[aligned._type],
      ].join(' ')}
      title={lines === null ? undefined : shown}
    >
      {shown}
    </p>
  ),
  text: ({ text: shown }) => shown,
});
