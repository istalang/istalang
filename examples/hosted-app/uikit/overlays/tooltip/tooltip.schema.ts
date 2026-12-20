/** Tooltip's props and help. */

import { z } from 'zod';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const tooltip = defineComponent(
  'Tooltip',
  {
    content: z.string(),
    children: nested({ trailing: true }),
  },
  {
    doc: {
      shows:
        'A short hint over the one component it holds, shown on hover or focus: a small dark box with light text.',
      behaves:
        'It appears after half a second of hover or when the keyboard focuses what it holds, and on touch after a long press; Escape hides it. The box wraps at about 240 px and never holds an action. What it holds is made focusable so the keyboard reaches the hint, and takes a focus ring.',
      use: 'Extra detail only, such as what a `badge` means: `tooltip("198 USD above the team limit") { badge("Over budget", Tone.Danger) }`. Anything needed to finish a task goes in help text or on the page, never only here.',
      notes:
        'An `iconButton` needs none: its `label` already is its tooltip, and wrapping it adds a second.',
      props: {
        content: 'The hint: one short sentence.',
        children: 'What it describes, as its trailing block: one component, a `badge` or a `text`.',
      },
    },
  },
);
