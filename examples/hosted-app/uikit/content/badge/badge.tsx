/**
 * A badge's view: its label in its tone, after a dot or an icon. Its frame takes plain values, so
 * the platform's own pages draw their badges (a part's count) through it too.
 */

import { type Drawn, uiOf } from '../../kit/ui.ts';
import { Icon } from '../../values/icon/icon.tsx';
import { toneColours } from '../../values/tone/tone.ts';
import { badge } from './badge.schema.ts';

type BadgeProps = Drawn<typeof badge>;

/** What leads the label: the icon, else the dot, if either. */
function Leading({ dot, icon }: Pick<BadgeProps, 'dot' | 'icon'>) {
  if (icon !== null) {
    return <Icon name={icon._type} />;
  }
  return dot ? <span aria-hidden="true" className="size-1.5 rounded-full bg-current" /> : null;
}

export function BadgeFrame({
  label,
  tone = 'Neutral',
  dot = false,
  icon = null,
}: {
  readonly label: string;
  readonly tone?: BadgeProps['tone']['_type'];
  readonly dot?: boolean;
  readonly icon?: BadgeProps['icon'];
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-sm px-2 py-0.5 font-medium text-badge ${toneColours[tone].wash} ${toneColours[tone].text}`}
    >
      <Leading dot={dot} icon={icon} />
      {label}
    </span>
  );
}

export const badgeUi = uiOf(badge, {
  view: ({ label, tone, dot, icon }) => (
    <BadgeFrame dot={dot} icon={icon} label={label} tone={tone._type} />
  ),
  text: ({ label }) => `[${label}]`,
});
