/** Switch's props and help. */

import { z } from 'zod';
import { defineComponent } from '../../kit/schema.ts';
import { field, fieldDoc } from '../field/field.schema.ts';

export const switchInput = defineComponent(
  'Switch',
  {
    ...field(z.boolean()),
    description: z.string().nullable(),
  },
  {
    doc: {
      shows:
        'A toggle, a pill 38 px wide with a sliding knob, with its label beside it and, under the label, its `description` in muted ink: one setting on or off, `true` or `false` in its state. It is as wide as its label, not its column. Its `help` or `error` sits under that row.',
      behaves:
        'Pressing the toggle or its label flips its state at once; on, the pill is filled and the knob slides to the end (without motion when the reader asks for less). `disabled` and `readOnly` dim it. An `error` colours its message only.',
      use: 'A setting that takes effect the moment it is flipped, with no Save: notifications, live updates. In a `form` that saves on submit, use `checkbox` instead.',
      props: {
        ...fieldDoc,
        label: 'Names the setting it turns on or off, beside the toggle.',
        required: 'Draws no mark on a switch: say it in `help`.',
        description: 'A line of detail under the label, such as what turning it on does.',
      },
    },
  },
);
