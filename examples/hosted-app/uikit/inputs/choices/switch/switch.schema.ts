/** A setting turned on or off at once, with no Save (kit: Switch). */

import { z } from 'zod';
import { defineComponent } from '../../../kit/schema.ts';
import { field } from '../../field/field.schema.ts';

export const switchInput = defineComponent('Switch', {
  ...field(z.boolean()),
  description: z.string().nullable(),
});
