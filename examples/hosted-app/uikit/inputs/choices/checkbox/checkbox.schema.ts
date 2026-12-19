/** A single yes or no saved with its form (kit: Checkbox). */

import { z } from 'zod';
import { defineComponent } from '../../../kit/schema.ts';
import { field } from '../../field/field.schema.ts';

export const checkbox = defineComponent('Checkbox', {
  ...field(z.boolean()),
  description: z.string().nullable(),
});
