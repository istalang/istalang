/**
 * A timeline event's view: its dot in its tone (its icon in it, if it has one) on the line joining
 * the events, what happened, who did it (the platform's name for them) and when, a line on it.
 */

import { useContext } from 'react';
import { Profiles } from '../../content/avatar/profiles.ts';
import { type Drawn, uiOf } from '../../kit/ui.ts';
import { Icon } from '../../values/icon/icon.tsx';
import { toneColours } from '../../values/tone/tone.ts';
import { timelineItem } from './timeline-item.schema.ts';

function TimelineItemView({
  title,
  time,
  description,
  actor,
  tone,
  icon,
}: Drawn<typeof timelineItem>) {
  const name = useContext(Profiles);
  const colours = toneColours[tone._type];
  return (
    <li className="relative flex gap-3 pb-5 last:pb-0 [&:not(:last-child)]:before:absolute [&:not(:last-child)]:before:start-3 [&:not(:last-child)]:before:top-7 [&:not(:last-child)]:before:bottom-1 [&:not(:last-child)]:before:w-px [&:not(:last-child)]:before:bg-hairline">
      <span
        className={`flex size-6 shrink-0 items-center justify-center rounded-full ${colours.wash} ${colours.text}`}
      >
        {icon === null ? (
          <span aria-hidden="true" className={`size-2 rounded-full ${colours.fill}`} />
        ) : (
          <Icon className="size-3.5" name={icon._type} />
        )}
      </span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="font-medium text-ink-1 text-row">{title}</span>
        <span className="text-ink-3 text-sm">
          {actor === null ? time : `${name(actor)} · ${time}`}
        </span>
        {description === null ? null : <span className="text-ink-2 text-sm">{description}</span>}
      </div>
    </li>
  );
}

export const timelineItemUi = uiOf(timelineItem, {
  view: (props) => <TimelineItemView {...props} />,
  text: ({ title, time }) => `${title} (${time})`,
});
