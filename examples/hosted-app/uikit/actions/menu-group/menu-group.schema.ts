/** MenuGroup's props and help. */

import { z } from 'zod';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const menuGroup = defineComponent(
  'MenuGroup',
  {
    title: z.string().nullable(),
    items: nested({ trailing: true }),
  },
  {
    doc: {
      shows:
        'Menu items that belong together, under an optional small title, set apart from what is above by a line.',
      behaves:
        'The title is small uppercase monospace. The line and the space above it are left out when it is the first thing in the menu.',
      use: 'Inside a `menu`, to part its items into kinds (a title such as "Export" or "Edit"), or, with no title, to set a few apart, such as the destructive ones.',
      props: {
        title: 'A caption over its items; none draws only the dividing line.',
        items: 'Its `menuItem`s, as its trailing block.',
      },
    },
  },
);
