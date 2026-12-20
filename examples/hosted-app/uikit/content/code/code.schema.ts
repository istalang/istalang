/** Code's props and help. */

import { z } from 'zod';
import { defineComponent } from '../../kit/schema.ts';

export const code = defineComponent(
  'Code',
  {
    text: z.string(),
    block: z.boolean().default(false),
  },
  {
    doc: {
      shows:
        'Code as it is written, on the mono face: an id, a path or a key inline, or with `block` several lines in a dark panel.',
      behaves:
        "Inline, it is a small run on a muted fill, as wide as its text and never stretched by the column it sits in. A `block` is a panel as wide as its column that keeps the text's line breaks and spaces, never wraps and scrolls sideways when a line is wider than the panel. There is no syntax colouring and no copy button.",
      use: 'Ids, paths, keys and short snippets inline; `block` for a few lines of code or a payload. Prose is a `text`.',
      props: {
        text: 'The code, exactly as written.',
        block: 'A panel of several lines instead of an inline run.',
      },
    },
  },
);
