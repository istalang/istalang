/** Row's props and help; its help is what the LSP shows (doc-comments.ts), not repeated here. */

import { z } from 'zod';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { align } from '../../values/align/align.schema.ts';
import { justify } from '../../values/justify/justify.schema.ts';
import { size } from '../../values/size/size.schema.ts';

export const row = defineComponent(
  'Row',
  {
    gap: size.default({ _type: 'Sm' }),
    align: align.default({ _type: 'Center' }),
    justify: justify.default({ _type: 'Start' }),
    wrap: z.boolean().default(true),
    children: nested({ trailing: true }),
  },
  {
    doc: {
      shows:
        'Small things side by side on one line, wrapping onto the next when they run out of room: badges, buttons, an avatar next to a name.',
      behaves:
        'It wraps rather than squeezing its children, and never turns into a column on its own; the box width changes nothing else about it. A `separator` with `Orientation.Vertical` inside it draws a line as tall as the row.',
      use: 'For small things only. Page columns are a `grid`; a column of things is a `stack`. `justify: Justify.Between` puts a title or a count at one end and its actions at the other.',
      props: {
        gap: 'Space between children, and between wrapped lines (`Size.Sm` 8, `Md` 16, `Lg` 24 px).',
        align: 'How children line up top to bottom when they differ in height.',
        justify:
          'How they spread along the row: `Start` and `End` follow the reading direction; `Between` spreads them, the first at the start and the last at the end.',
        wrap: 'False keeps one line: children never drop to the next.',
        children: 'What sits in the row, as the trailing block.',
      },
    },
  },
);
