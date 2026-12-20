/** Heading's props and help. */

import { z } from 'zod';
import { int } from '../../kit/ista-types.ts';
import { defineComponent } from '../../kit/schema.ts';
import { REGULAR_FROM } from '../../kit/styling/size-class.ts';

/** A heading's level unless the view says otherwise (the kit's default). */
const HEADING_LEVEL = 2n;

export const heading = defineComponent(
  'Heading',
  {
    text: z.string(),
    level: int().default(HEADING_LEVEL),
  },
  {
    doc: {
      shows:
        "A title in the kit's type scale, for a part or a group inside a `stack`: level 2 for a part of a screen, level 3 for a group within it. `page`, `section` and `card` draw their own titles at these same levels.",
      behaves: `Levels 1 and 2 are smaller in a compact box (under ${REGULAR_FROM} px wide): 26 px instead of 32 for level 1, 19 px instead of 21 for level 2. Level 3 (15.5 px, just above body text) stays as it is. A long title wraps over lines and is never truncated. A level below 1 draws as 1 and one above 3 as 3. Screen readers get it as a heading of its level.`,
      use: "For the titles `page`, `section` and `card` don't draw: a part of a screen or a group inside a card. Level 1 is the `page`'s own title, so one in the body is rarely needed. Plain text only; secondary lines under a title are a `text`.",
      props: {
        text: 'The title, as plain text.',
        level: '1 for a page title, 2 for a part, 3 for a group.',
      },
    },
  },
);
