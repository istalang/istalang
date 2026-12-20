/**
 * Form's props and help. The kit validates and submits nothing (kit-design.md §1): a form lays its
 * fields out, and its `errors` are the view's own.
 */

import { z } from 'zod';
import { int } from '../../kit/ista-types.ts';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { REGULAR_FROM } from '../../kit/styling/size-class.ts';

export const form = defineComponent(
  'Form',
  {
    columns: int().default(1n),
    errors: z.array(z.string()).default([]),
    actions: nested(),
    children: nested({ trailing: true }),
  },
  {
    doc: {
      shows:
        'Fields to be read top to bottom, in one or two columns, with form-wide `errors` above them and its `actions` below, 16 px apart.',
      behaves: `It only lays out: it validates and submits nothing, and is no HTML form, so Enter in a field does nothing; the buttons in \`actions\` do the work, each field takes its own \`error\`. Two columns are equal and need a box at least ${REGULAR_FROM} px wide (the one it sits in: the page, a section, a card or a dialog, never the window); narrower, the fields stack in one. A field with \`span: Span.Full\`, a \`section\` or a \`separator\` takes the whole row. A form with \`errors\` draws a danger alert above the fields, titled \`1 thing needs attention\` or \`3 things need attention\`, one bullet per message; with none it draws nothing.`,
      use: "Wherever several inputs are filled in together: a request, a profile, settings. Fields sit side by side only through `columns`. A `section` titles a group of fields. Put each field's message in its own `error`, and only what belongs to no single field (two dates that overlap, say) in `errors`. Never inside a table.",
      props: {
        columns: `How many columns the fields sit in, 1 or 2 (more reads as 2); two only from a regular box (${REGULAR_FROM} px) up.`,
        errors:
          'Messages about the form as a whole, in an alert above the fields; none draws no alert.',
        actions: `Buttons below the fields, at their end, written primary last: in a compact box (under ${REGULAR_FROM} px wide) they stack full width, and past three they fold into a More menu, never the primary.`,
        children:
          'The fields, as its trailing block, with any `section` or `separator` between them.',
      },
    },
  },
);
