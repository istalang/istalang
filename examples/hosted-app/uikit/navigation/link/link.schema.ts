/** Link's props and help. */

import { z } from 'zod';
import { action } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const link = defineComponent(
  'Link',
  {
    text: z.string(),
    href: z.string().nullable(),
    press: action({ optional: true }),
    external: z.boolean().default(false),
  },
  {
    doc: {
      shows: 'Words that go somewhere: underlined, in the quiet ink, darker on hover.',
      behaves:
        '`href` navigates to that address. With `external` it opens a new tab, an arrow after the text; `press` runs an action instead. It is as wide as its text, never stretched by its column, and keyboard-pressable like any link.',
      use: 'Where a person goes to another screen or document: a `page`\'s `back` (`link("Requests", href: "/requests")`), a policy, a help page. A press that does something (saves, approves) is a `button`, not a link.',
      props: {
        text: 'The words; say where it goes, not "click here".',
        href: 'The address it navigates to; none for a link that acts through `press`.',
        press:
          'What a press does (`responds`, `calls` or `runs`), for a link that acts rather than navigates.',
        external: 'Opens `href` in a new tab and adds an arrow after the text.',
      },
    },
  },
);
