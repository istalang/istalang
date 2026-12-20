/** Checkbox's props and help. */

import { z } from 'zod';
import { defineComponent } from '../../kit/schema.ts';
import { field, fieldDoc } from '../field/field.schema.ts';

export const checkbox = defineComponent(
  'Checkbox',
  {
    ...field(z.boolean()),
    description: z.string().nullable(),
  },
  {
    doc: {
      shows:
        'An 18 px box with its label beside it and, under the label, its `description` in muted ink: one yes or no, `true` or `false` in its state. It is as wide as its label, not its column. Its `help` or `error` sits under that row.',
      behaves:
        'Pressing the box or its label flips its state at once. Checked, the box is filled with a tick. `disabled` and `readOnly` dim the box. An `error` colours its message only: the box gets no red border.',
      use: "One yes or no that goes with a form's other answers, such as agreeing to terms or copying someone in. Several related picks from a list: `checkboxGroup`. A setting that applies the moment it is flipped: `switch`; in a `form` that saves on submit, use a checkbox instead.",
      props: {
        ...fieldDoc,
        label: 'Says what checking means (`"I agree to the terms"`), beside the box.',
        required:
          'Draws no mark on a checkbox: say it in `help`, or in `error` when it is left unchecked.',
        description: 'A line of detail under the label.',
      },
    },
  },
);
