/** Code as it is written (kit: Code): inline, or a `block` that keeps its lines and scrolls sideways. */

import { z } from 'zod';
import { defineComponent } from '../../kit/schema.ts';

export const code = defineComponent('Code', {
  text: z.string(),
  block: z.boolean().default(false),
});
