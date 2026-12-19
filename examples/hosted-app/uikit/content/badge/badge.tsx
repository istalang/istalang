/** A badge's view: its label in its tone, after a dot or an icon. */

import { type Drawn, uiOf } from '../../kit/ui.ts';
import { Icon } from '../../values/icon/icon.tsx';
import { toneColours } from '../../values/tone/tone.ts';
import { badge } from './badge.schema.ts';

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
      className={`inline-flex items-center gap-1 rounded-sm px-2 py-0.5 font-medium text-badge ${toneColours[tone._type].wash} ${toneColours[tone._type].text}`}
    >
      <Leading dot={dot} icon={icon} />
      {label}
    </span>
  ),
  text: ({ label }) => `[${label}]`,
});
