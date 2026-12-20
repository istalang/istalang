/**
 * When's props and help. Hand-written in ista (when.ista): hidden, it evaluates no child and takes
 * no event below it, which the kit's generic encoding can't gate. Its ista's comments are held to
 * the help below (generate.test.ts).
 */

import { z } from 'zod';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const when = defineComponent(
  'When',
  { shown: z.boolean(), children: nested({ trailing: true }) },
  {
    handWritten: true,
    doc: {
      shows:
        "Its children only while `shown`; nothing of its own, so each child stays an item of the container around it, spaced by that container's gap.",
      behaves:
        "A child grows in as it shows and shrinks out as it hides, at the kit's reveal pace; what is shown when the view first draws doesn't grow in. Hidden, its children are neither drawn nor evaluated (their computeds and queries don't run) and take no event. They are set up once, so their states are kept while hidden.",
      use: 'Fields or sections that depend on an answer: the dates of a leave only once its kind is picked, a reason only when a request is rejected.',
      props: {
        shown: 'Whether its children show; a `State<Bool>` or a `computed` to follow one.',
        children: 'What shows, as its trailing block.',
      },
    },
  },
);
