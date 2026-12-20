/** TextArea's props and help. */

import { z } from 'zod';
import { int } from '../../kit/ista-types.ts';
import { defineComponent } from '../../kit/schema.ts';
import { boxedFieldDoc, field } from '../field/field.schema.ts';
import { textInput } from '../text-input/text-input.schema.ts';

/** How many lines a text area is high at first (the kit's default). */
const STARTING_ROWS = 3n;

export const textArea = defineComponent(
  'TextArea',
  {
    ...field(z.string()),
    rows: int().default(STARTING_ROWS),
    placeholder: z.string().nullable(),
    maxLength: int().nullable(),
  },
  {
    doc: {
      shows:
        'A multi-line text box under its label, as wide as its column, for notes, reasons and descriptions. Its `help` or `error` sits under it.',
      behaves:
        'Each change is written to its state as it is typed. It starts `rows` lines high, grows with the text up to twice that, then scrolls inside; it has no drag handle. Focus gives the box a strong border and a ring, an `error` a red one. Its text is 14 px, 16 px on a touch screen, where a phone zooms into a smaller one on focus.',
      use: 'Text longer than a line. One line: `textInput`. In a `form` laid out in two columns, give it `span: Span.Full`.',
      props: {
        ...boxedFieldDoc,
        placeholder: textInput.doc.props.placeholder,
        rows: 'How many lines high it starts; it grows to twice that as the text grows, then scrolls.',
        maxLength:
          'The most characters it takes: typing stops there. From 80 % of it, a count such as `98 / 500` shows at the end of the line under the box.',
      },
    },
  },
);
