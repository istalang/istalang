/**
 * Separator's props and help; its help is what the LSP shows (doc-comments.ts), not repeated here.
 */

import { z } from 'zod';
import { enumOf } from '../../kit/ista-types.ts';
import { defineComponent } from '../../kit/schema.ts';

export const orientation = enumOf('Orientation', ['Horizontal', 'Vertical'], {
  about: 'Which way a separator runs.',
  members: {
    Horizontal: "A line across its box's width, with its `label` centred on it if it has one.",
    Vertical:
      'A line up the full height of the `row` it sits in, between two groups of items; it draws no label.',
  },
});

export const separator = defineComponent(
  'Separator',
  {
    label: z.string().nullable(),
    orientation: orientation.default({ _type: 'Horizontal' }),
  },
  {
    doc: {
      shows:
        'A thin line between groups that belong together but read better apart, with an optional short `label` centred on it, such as "or".',
      behaves:
        'A horizontal one spans the width of its box; a vertical one runs the height of the `row` it sits in. A `label` is small, quiet text between two lines. In a `grid` or `form` it takes the whole row. The box width changes nothing about it.',
      use: 'Prefer the gaps of `stack` and `section`: reach for a line only when space alone is not enough, such as totals under a list, "or" between two ways to sign in, or counts side by side in a `row`. Inside a `card` it is how to part groups, since a card never holds a card.',
      props: {
        label: 'Short text centred on a horizontal line, such as `"or"`.',
        orientation: '`Orientation.Vertical` only inside a `row`.',
      },
    },
  },
);
