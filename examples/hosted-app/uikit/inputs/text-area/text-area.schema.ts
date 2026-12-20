/** Several lines of plain text (kit: TextArea), `rows` high at first; `maxLength` stops typing. */

import { z } from 'zod';
import { int } from '../../kit/ista-types.ts';
import { defineComponent } from '../../kit/schema.ts';
import { field } from '../field/field.schema.ts';

/** How many lines a text area is high at first (the kit's default). */
const STARTING_ROWS = 3n;

export const textArea = defineComponent('TextArea', {
  ...field(z.string()),
  rows: int().default(STARTING_ROWS),
  placeholder: z.string().nullable(),
  maxLength: int().nullable(),
});
