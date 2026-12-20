/** Menu's props and help. */

import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { SMALL_WINDOW } from '../../kit/styling/size-class.ts';
import { align } from '../../values/align/align.schema.ts';

export const menu = defineComponent(
  'Menu',
  {
    trigger: nested(),
    align: align.default({ _type: 'End' }),
    items: nested({ trailing: true }),
  },
  {
    doc: {
      shows:
        "A list of actions that opens from a trigger button, as a floating panel below it: row actions, a More menu, a person's menu.",
      behaves: `Pressing the trigger opens the items, flipping above it near the bottom of the window. Arrow keys move between items, typing jumps to the one whose label matches, Escape closes it; pressing an item runs its action and closes the menu. The panel is at least 200 px wide. In a window under ${SMALL_WINDOW} px it is instead a sheet from the bottom edge, full width, at most 70% of the window tall, with roomier rows.`,
      use: 'Actions that belong behind a button, not beside it: `menu(trigger: iconButton(Icon.Ellipsis, "More")) {[ … ]}`. Parted into kinds with `menuGroup`. To choose a value, use a `select`, not a menu.',
      notes: 'The trigger must hold no `press` of its own: opening the menu is its whole job.',
      props: {
        trigger: 'The `button` or `iconButton` that opens it, written without a `press`.',
        align:
          'Which edge of the trigger the panel lines up with: `Align.Start` for its start; every other value, and the default, its end.',
        items: 'Its `menuItem`s and `menuGroup`s, as its trailing block.',
      },
    },
  },
);
