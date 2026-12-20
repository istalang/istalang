/** NumberInput's props and help. */

import { z } from 'zod';
import { enumOf, int } from '../../kit/ista-types.ts';
import { defineComponent } from '../../kit/schema.ts';
import { REGULAR_FROM } from '../../kit/styling/size-class.ts';
import { boxedFieldDoc, field } from '../field/field.schema.ts';

export const numberFormat = enumOf('NumberFormat', ['Number', 'Currency', 'Percent'], {
  about: "What follows a number input's number.",
  members: {
    Number: 'Nothing: the number alone.',
    Currency: "The input's `currency` code, such as `EUR`.",
    Percent: 'A `%`. The state holds the number as typed: 5 is 5 %, never 0.05.',
  },
});

export const numberInput = defineComponent(
  'NumberInput',
  {
    ...field(int()),
    format: numberFormat.default({ _type: 'Number' }),
    currency: z.string().nullable(),
    min: int().nullable(),
    max: int().nullable(),
    step: int().default(1n),
    unit: z.string().nullable(),
    stepper: z.boolean().default(false),
  },
  {
    doc: {
      shows:
        'A box for a whole number under its label, as wide as its column, with its unit, currency code or `%` after the number and, with `stepper`, a − and a + at its ends.',
      behaves: `Each number typed is written to its state as it is typed. It always holds a number: what is typed that is no whole number (nothing, \`1.5\`, a letter) isn't written, stays shown while the box has focus, and gives way to the state's number when it is left. The number shows grouped as the reader's locale groups it (\`1,234,567\`), and typing with or without the group separators reads alike. A number typed below \`min\` or above \`max\` is written as that bound. The stepper's buttons step by \`step\`, stop at the bounds and are disabled with the input. A phone offers its numeric keyboard. The box is 40 px high, 44 px in a compact box (under ${REGULAR_FROM} px wide); its text is 14 px, 16 px on a touch screen, where a phone zooms into a smaller one on focus.`,
      use: "Anything that is a whole number: a count, an amount, a percentage, hours. `stepper` suits small counts; `min` and `max` hold it to what is valid. Digits that aren't a quantity (a phone number, an id) belong in `textInput`.",
      notes:
        'It holds an `Int`: there are no decimals. `min` and `max` hold what a person types or steps to, not a number the state already holds.',
      props: {
        ...boxedFieldDoc,
        format:
          'What follows the number: nothing, the `currency` code or a `%` (`NumberFormat`). The number itself is shown the same under each.',
        currency:
          'The code shown after the number under `NumberFormat.Currency`, such as `EUR`; unused under the other formats.',
        min: 'The lowest number it writes: a lower one typed is written as `min`, and the stepper stops there.',
        max: 'The highest number it writes: a higher one typed is written as `max`, and the stepper stops there.',
        step: "How much one press of the stepper's − or + changes the number. What is typed isn't held to it.",
        unit: "Text after the number, such as `kg` or `days`, in place of the format's own.",
        stepper: 'Adds a − before and a + after the number, inside the box, for small counts.',
      },
    },
  },
);
