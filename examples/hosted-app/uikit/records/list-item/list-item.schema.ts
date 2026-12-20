/**
 * ListItem's props and help.
 *
 * - `icon` beside `leading` is two ways to fill one place while the kit has no Icon component to
 *   nest there: an icon is a value, an Avatar a component. Once an icon can be nested, `leading`
 *   alone holds either.
 */

import { z } from 'zod';
import { action, nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { REGULAR_FROM } from '../../kit/styling/size-class.ts';
import { icon } from '../../values/icon/icon.schema.ts';

export const listItem = defineComponent(
  'ListItem',
  {
    title: z.string(),
    description: z.string().nullable(),
    icon: icon.nullable(),
    press: action({ optional: true }),
    leading: nested(),
    trailing: nested(),
  },
  {
    doc: {
      shows:
        'One record of a `list`: its title, a quieter line under it, something at its start (an avatar, or an icon on a small rounded tile) and something at its end (a badge, a few words, a button or a menu).',
      behaves: `With a \`press\`, pressing anywhere on the item runs it, its title being the button, and a chevron at its end says it opens something; it fills on hover where a pointer hovers. Whatever \`trailing\` holds keeps its own presses, which don't press the item. In a compact box (under ${REGULAR_FROM} px wide) the trailing part wraps under the title, lined up with it, and what leads the item spans both lines.`,
      use: "Only inside `list`. Lead with an `avatar` for a person, an icon for a kind of thing (a file, a bell). Trail with a `badge` for a status, `text` for a figure or date, an `iconButton` or `menu` for a quick action. Don't trail a button that does what pressing the item does.",
      props: {
        title: 'What the record is called.',
        description:
          'A line under the title, quieter and smaller: a size, a role, when. None draws no line.',
        icon: 'An icon on a small tile at the start; not shown when `leading` is given.',
        press:
          'What pressing the item does (`responds`, `calls` or `runs`); none for an item that only shows.',
        leading: 'What leads the item, usually an `avatar`; outranks `icon`.',
        trailing: 'What ends the item: a `badge`, `text`, an `iconButton` or a `menu`.',
      },
    },
  },
);
