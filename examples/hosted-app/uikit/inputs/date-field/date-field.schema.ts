/** A date, as ISO 8601 text; `required` shows an error while it is blank. */

import { z } from 'zod';
import { bind } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const dateField = defineComponent('DateField', {
  label: z.string(),
  value: bind(z.string()),
  required: z.boolean().default(false),
});
