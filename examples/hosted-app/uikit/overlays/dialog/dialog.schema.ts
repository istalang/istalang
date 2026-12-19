/**
 * A focused task on top of the page (kit: Dialog): open while its bind holds true; Escape, its close
 * button or a press outside set it false. Its body is its children, its actions one row at its end.
 */

import { z } from 'zod';
import { bind, nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { size } from '../../values/size/size.schema.ts';

export const dialog = defineComponent('Dialog', {
  title: z.string(),
  open: bind(z.boolean()),
  description: z.string().nullable(),
  size: size.default({ _type: 'Md' }),
  actions: nested(),
  children: nested({ trailing: true }),
});
