/** A badge's view: a pill in its tone. */

import type { ToneName } from '../../content/tone/tone.ts';
import { uiOf } from '../../kit/ui.ts';
import { badge } from './badge.schema.ts';

const tones: Readonly<Record<ToneName, string>> = {
  Neutral: 'bg-slate-100 text-slate-700',
  Info: 'bg-sky-100 text-sky-800',
  Success: 'bg-emerald-100 text-emerald-800',
  Warning: 'bg-amber-100 text-amber-800',
  Danger: 'bg-rose-100 text-rose-800',
};

export const badgeUi = uiOf(badge, {
  view: ({ label, tone }) => (
    <span className={`rounded-full px-2 py-0.5 font-medium text-xs ${tones[tone._type]}`}>
      {label}
    </span>
  ),
  text: ({ label }) => `[${label}]`,
});
