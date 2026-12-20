/**
 * Timeline's props and help.
 *
 * - The view gives the events oldest first, as they happened; `order` only picks which end is drawn
 *   first, so a view never reverses its own list to suit the drawing.
 */

import { enumOf } from '../../kit/ista-types.ts';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const timelineOrder = enumOf('TimelineOrder', ['Newest', 'Oldest'], {
  about: 'Which end of a timeline its latest event is at.',
  members: {
    Newest: 'The latest event first, at the top: the usual way to read a history.',
    Oldest: 'The earliest event first, at the top, in the order the view gave them.',
  },
});

export const timeline = defineComponent(
  'Timeline',
  {
    order: timelineOrder.default({ _type: 'Newest' }),
    items: nested({ trailing: true }),
  },
  {
    doc: {
      shows:
        'What happened to a record, event by event, on a vertical line joining a dot per event: the usual audit trail of a process (approvals, comments, status changes). Its events are `timelineItem`s.',
      behaves:
        "Give the events oldest first, as they happened: `Newest` (the default) draws them last first, `Oldest` as given. The line runs between the dots, none after the last. Each event shows its title with its time at the title's end (wrapping under the title when the box is narrow), and a quieter line under it with who did it and what they said. It looks the same at every width. With no events it draws nothing.",
      use: 'A record\'s history, under its summary, in a section titled "History". For a record\'s facts as they are now, use `descriptionList`; for many records with the same fields, `table`.',
      props: {
        order: 'Which end the latest event is at (`TimelineOrder`).',
        items: 'Its events, as the trailing block of `timelineItem`s, oldest first.',
      },
    },
  },
);
