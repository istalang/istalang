/** A badge's view: its label in its tone, after a dot or an icon. */

import { type Drawn, uiOf } from '../../kit/ui.ts';
import { Icon } from '../../values/icon/icon.tsx';
import type { ToneName } from '../../values/tone/tone.ts';
import { badge } from './badge.schema.ts';

const tones: Readonly<Record<ToneName, string>> = {
  Neutral: 'bg-slate-100 text-slate-700',
  Info: 'bg-sky-100 text-sky-800',
  Success: 'bg-emerald-100 text-emerald-800',
  Warning: 'bg-amber-100 text-amber-800',
  Danger: 'bg-rose-100 text-rose-800',
};

/** What leads the label: the icon, else the dot, if either. */
function Leading({ dot, icon }: Pick<Drawn<typeof badge>, 'dot' | 'icon'>) {
  if (icon !== null) {
    return <Icon name={icon._type} />;
  }
  return dot ? <span aria-hidden="true" className="size-1.5 rounded-full bg-current" /> : null;
}

export const badgeUi = uiOf(badge, {
  view: ({ label, tone, dot, icon }) => (
    <span
      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium text-xs ${tones[tone._type]}`}
    >
      <Leading dot={dot} icon={icon} />
      {label}
    </span>
  ),
  text: ({ label }) => `[${label}]`,
});
