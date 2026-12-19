/** A short status or category on a record (kit: Badge): a dot for a status, or an icon. */

import { z } from 'zod';
import { defineComponent } from '../../kit/schema.ts';
import { icon } from '../../values/icon/icon.schema.ts';
import { tone } from '../../values/tone/tone.schema.ts';

export const badge = defineComponent('Badge', {
  label: z.string(),
  tone: tone.default({ _type: 'Neutral' }),
  dot: z.boolean().default(false),
  icon: icon.nullable(),
});
