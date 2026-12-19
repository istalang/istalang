/**
 * A timeline event's view: its dot in its tone (its icon in it, if it has one) on the line joining
 * the events, what happened with when at the row's end (in the person's locale), then who did it
 * (the platform's name for them) and what it said, on the line under.
 */

import { useContext } from 'react';
import { useLocale } from 'react-aria-components';
import { Profiles } from '../../content/avatar/profiles.ts';
import { type Drawn, uiOf } from '../../kit/ui.ts';
import { Icon } from '../../values/icon/icon.tsx';
import { toneColours } from '../../values/tone/tone.ts';
import { timelineItem } from './timeline-item.schema.ts';

/** `time`, an ISO 8601 instant, as `locale` writes a date and time; as given if it is none. */
const whenOf = (time: string, locale: string) => {
  const instant = new Date(time);
  return Number.isNaN(instant.getTime())
    ? time
    : new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(instant);
};

function TimelineItemView({
  title,
  time,
  description,
  actor,
  tone,
  icon,
}: Drawn<typeof timelineItem>) {
  const name = useContext(Profiles);
  const { locale } = useLocale();
  const when = whenOf(time, locale);
  const colours = toneColours[tone._type];
  return (
    <li className="relative flex gap-3 pb-4 last:pb-0 [&:not(:last-child)]:before:absolute [&:not(:last-child)]:before:start-2.75 [&:not(:last-child)]:before:top-6 [&:not(:last-child)]:before:bottom-0 [&:not(:last-child)]:before:w-0.5 [&:not(:last-child)]:before:bg-surface-container">
      <span
        className={`flex size-6 shrink-0 items-center justify-center rounded-full ${colours.wash} ${colours.text}`}
      >
        {icon === null ? (
          <span aria-hidden="true" className={`size-2 rounded-full ${colours.fill}`} />
        ) : (
          <Icon className="size-3.5" name={icon._type} />
        )}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="font-medium text-base text-ink-1">{title}</span>
          <time className="whitespace-nowrap text-ink-2 text-sm" dateTime={time}>
            {when}
          </time>
        </span>
        {actor === null && description === null ? null : (
          <span className="text-ink-2 text-row">
            {[actor === null ? null : name(actor), description]
              .filter((part) => part !== null)
              .join(' · ')}
          </span>
        )}
      </div>
    </li>
  );
}

export const timelineItemUi = uiOf(timelineItem, {
  view: (props) => <TimelineItemView {...props} />,
  text: ({ title, time }) => `${title} (${time})`,
});
