/** Caption's props and help. */

import { z } from 'zod';
import { defineComponent } from '../../kit/schema.ts';

export const caption = defineComponent(
  'Caption',
  {
    text: z.string(),
  },
  {
    doc: {
      shows:
        'A small eyebrow over a title or a group: a few words in spaced capitals on the mono face, in the secondary ink.',
      behaves:
        'You write it in normal case and it is drawn in capitals. A long one wraps and is never truncated. It has no states of its own and keeps its size in any box.',
      use: 'A few words that place what follows, such as the area or step a title belongs to ("Procurement · step 2"). Not a title (`heading`) and not body copy (`text`).',
      props: {
        text: 'The eyebrow, in normal case.',
      },
    },
  },
);
