/** Stat's props and help. */

import { z } from 'zod';
import { enumOf, structOf } from '../../kit/ista-types.ts';
import { defineComponent } from '../../kit/schema.ts';

export const direction = enumOf('Direction', ['Up', 'Down'], {
  about: 'Which way a number moves, or which way is good for it.',
  members: {
    Up: "Higher: drawn as an up arrow (↑) when it is the change's `direction`.",
    Down: "Lower: drawn as a down arrow (↓) when it is the change's `direction`.",
  },
});

export const change = structOf(
  'Change',
  { value: z.string(), direction, good: direction },
  {
    about: "How a stat's number moved since a point of comparison, and whether that is good news.",
    members: {
      value:
        'The change as text, with its sign or unit ("+8%", "0.4 days"), written after the arrow.',
      direction: 'Which way the number moved; sets the arrow.',
      good: 'Which way is good for this number. The change is green when `direction` is the same, red when not: `Down` for costs and waiting times.',
    },
  },
);

export const stat = defineComponent(
  'Stat',
  {
    label: z.string(),
    value: z.string(),
    help: z.string().nullable(),
    change: change.nullable(),
  },
  {
    doc: {
      shows:
        'One number that matters: a label, its value in large bold figures, an optional change beside the value and a small help line under it.',
      behaves:
        'The value and the change are text, drawn as given: the view formats them ("€4,120", "1.8 days"). A `change` shows an arrow (↑ for `Direction.Up`, ↓ for `Direction.Down`) and its text, green when its `direction` is its `good` one and red when not, so a rise in cost reads red. When the box is too narrow for both, the change wraps below the value. A stat takes no press and keeps its size in any box.',
      use: 'Dashboards and summaries: several in a `grid`, usually each in a `card`. Keep the label to a few words and the help to the period or the comparison ("This quarter").',
      props: {
        label: 'What is measured, in a few words.',
        value: 'The number, as the text to show.',
        help: 'A small line under the value, such as the period or the comparison.',
        change: 'How it moved (`Change`); none draws no change.',
      },
    },
  },
);
