/** DescriptionItem's props and help. */

import { z } from 'zod';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { span } from '../../values/span/span.schema.ts';

export const descriptionItem = defineComponent(
  'DescriptionItem',
  {
    label: z.string(),
    span: span.default({ _type: 'Cell' }),
    value: nested({ trailing: true }),
  },
  {
    doc: {
      shows:
        'One label and value pair of a `descriptionList`: the label small and quiet, the value in regular ink, under it or beside it as the list lays them out.',
      behaves:
        "The value is whatever its trailing block holds. The list decides where the pair sits and whether the label is above or beside the value. With `Span.Full` the pair takes the whole row of the list's columns, which changes nothing in a single column.",
      use: 'Only inside `descriptionList`. The value is a `text`, a `badge`, a `link`, or an `avatar` with its name. A long value, such as a justification, takes `Span.Full`.',
      props: {
        label: 'Names the value; keep it short.',
        span: 'Whether the pair takes its own cell of the list or the whole row (`Span`).',
        value: 'What the label names, as the trailing block.',
      },
    },
  },
);
