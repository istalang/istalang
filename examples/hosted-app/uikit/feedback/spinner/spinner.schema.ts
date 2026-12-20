/** Spinner's props and help. */

import { z } from 'zod';
import { defineComponent } from '../../kit/schema.ts';
import { size } from '../../values/size/size.schema.ts';

export const spinner = defineComponent(
  'Spinner',
  {
    label: z.string().nullable(),
    size: size.default({ _type: 'Md' }),
  },
  {
    doc: {
      shows:
        'A turning ring with an optional label beside it: something is loading and nothing better can be shown.',
      behaves:
        'The ring is 14, 20 or 28 px for Sm, Md and Lg, and stops turning for a person who asked their system for less motion. It is inline, as wide as ring and label together, and announced to screen readers as a status: they read the label, or "Loading" when there is none.',
      use: 'Prefer the own `loading` of a `button`, `card`, `table` or `list`, which shows the right placeholder; use a spinner for the rest: `spinner("Checking budget…")`.',
      props: {
        label: 'Said beside the ring, and always read by screen readers.',
        size: 'How big the ring is.',
      },
    },
  },
);
