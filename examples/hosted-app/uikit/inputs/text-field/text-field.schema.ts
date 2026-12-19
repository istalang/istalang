/** Text a person types, `lines` high; `required` shows an error while it is blank. */

import { z } from 'zod';
import { int } from '../../kit/ista-types.ts';
import { bind } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const textField = defineComponent('TextField', {
  label: z.string(),
  value: bind(z.string()),
  lines: int().default(1n),
  required: z.boolean().default(false),
});
