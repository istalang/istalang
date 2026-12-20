/** TextInput's props and help. */

import { z } from 'zod';
import { enumOf, int } from '../../kit/ista-types.ts';
import { defineComponent } from '../../kit/schema.ts';
import { REGULAR_FROM } from '../../kit/styling/size-class.ts';
import { boxedFieldDoc, field } from '../field/field.schema.ts';

export const textKind = enumOf('TextKind', ['Text', 'Email', 'Phone', 'Url', 'Password'], {
  about: 'What a text input is for, which sets the keyboard a phone offers and whether it masks.',
  members: {
    Text: 'Plain text: a name, a title, an id.',
    Email: 'An email address; a phone offers its email keyboard.',
    Phone: 'A phone number; a phone offers its dial pad.',
    Url: 'A web address; a phone offers its web keyboard.',
    Password: 'A secret: what is typed shows as dots.',
  },
});

export const textInput = defineComponent(
  'TextInput',
  {
    ...field(z.string()),
    kind: textKind.default({ _type: 'Text' }),
    placeholder: z.string().nullable(),
    maxLength: int().nullable(),
    search: z.boolean().default(false),
  },
  {
    doc: {
      shows:
        'A one-line text box under its label, as wide as its column, for names, titles, emails, phone numbers and ids. Its `help` or `error` sits under it.',
      behaves: `Each change is written to its state as it is typed. Focus gives the box a strong border and a ring, an \`error\` a red one. With \`search\`, a search icon sits at its start and, once there is text, a clear button at its end that empties it. The box is 40 px high, 44 px in a compact box (under ${REGULAR_FROM} px wide); its text is 14 px, 16 px on a touch screen, where a phone zooms into a smaller one on focus.`,
      use: 'One line of free text. Several lines: `textArea`; a number: `numberInput`; a pick from a list: `singleSelect`. `search: true` for the filter box above a list or table. In a `form`, give a wide one, such as a title, `span: Span.Full`.',
      notes:
        "The kit checks nothing: `TextKind.Email` doesn't refuse a bad address, so check it yourself and set `error`. The label says what is asked; `placeholder` is only an example, never the label.",
      props: {
        ...boxedFieldDoc,
        kind: "The browser's input of that kind: a phone offers the matching keyboard and a `Password` is masked (`TextKind`).",
        placeholder: 'An example of what to type, in muted ink while the box is empty.',
        maxLength:
          'The most characters it takes: typing stops there. From 80 % of it, a count such as `48 / 60` shows at the end of the line under the box.',
        search:
          'Adds a search icon before the text and a clear button after it once something is typed.',
      },
    },
  },
);
