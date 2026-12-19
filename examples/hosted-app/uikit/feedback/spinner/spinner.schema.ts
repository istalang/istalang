/**
 * Something is loading and nothing better can be shown (kit: Spinner); a component's own `loading`
 * is preferred. Its label is shown beside it, and always read by screen readers.
 */

import { z } from 'zod';
import { defineComponent } from '../../kit/schema.ts';
import { size } from '../../values/size/size.schema.ts';

export const spinner = defineComponent('Spinner', {
  label: z.string().nullable(),
  size: size.default({ _type: 'Md' }),
});
