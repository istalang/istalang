/** Rows (`tableRow`s) under `columns`. */

import { z } from 'zod';
import { children } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const table = defineComponent('Table', {
  columns: z.array(z.string()),
  children: children(),
});
