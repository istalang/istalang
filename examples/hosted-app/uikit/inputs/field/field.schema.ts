/**
 * The props every input shares (the kit's field frame), declared once and spread into each input's
 * schema, and their help: `fieldDoc`, only what is true of every input, and `boxedFieldDoc` for
 * an input drawn in the kit's control box (control.ts), each spread into an input's doc. The kit
 * decides nothing about a value's validity, so no prop here carries a rule.
 */

import { z } from 'zod';
import { bind } from '../../kit/props.ts';
import { span } from '../../values/span/span.schema.ts';

/** An input's props, binding a value of `value`'s schema. */
export const field = <T extends z.ZodType>(value: T) => ({
  label: z.string(),
  value: bind(value),
  help: z.string().nullable(),
  error: z.string().nullable(),
  required: z.boolean().default(false),
  disabled: z.boolean().default(false),
  readOnly: z.boolean().default(false),
  span: span.default({ _type: 'Cell' }),
});

/** The help of each prop `field` gives, true of every input, for an input's doc to spread and,
 * where its control reads a prop differently (a checkbox's label), to override. */
export const fieldDoc: Readonly<Record<keyof ReturnType<typeof field>, string>> = {
  label: 'What the input is called, which a screen reader reads too.',
  value:
    'The state it shows and edits, as `state.bind()`, or `state.bind("name")` for one field of a struct state.',
  help: 'A muted line under the input, for a format, a limit or why you ask; one line where possible. `error` takes its place while there is one.',
  error:
    'Why the value is wrong, shown in place of `help` in the danger colour with an alert icon. The kit checks nothing: set it from your own check, `none` for no error.',
  required:
    'Draws a red `*` after the label; nothing is checked. Where most fields are required, write `"Optional"` in `help` on the others instead.',
  disabled: "Dims it; it can't be focused or changed.",
  readOnly: 'Shows the value without letting it change, for a review step.',
  span: '`Span.Full` takes the whole row of a `form` or `grid` laid out in columns; `Span.Cell` sits in one column.',
};

/** `fieldDoc` for an input drawn in the kit's control box (control.ts), whose box shows its label,
 * an error, and being disabled or read only. */
export const boxedFieldDoc: typeof fieldDoc = {
  ...fieldDoc,
  label: 'What the input is called, above its box, which a screen reader reads too.',
  error: `${fieldDoc.error} The box also gets a red border and ring.`,
  disabled: "Greys the box and dims its text; it can't be focused or changed.",
  readOnly: `${fieldDoc.readOnly} The box loses its border and takes the panel fill.`,
};

/** `fieldDoc` for an input that draws its own label beside its mark (a checkbox, a switch). */
export const markedFieldDoc: typeof fieldDoc = {
  ...fieldDoc,
  required: 'Draws no mark: say it in `help`, or in `error` when it is left unset.',
  readOnly: `${fieldDoc.readOnly} It dims as \`disabled\` does.`,
};
