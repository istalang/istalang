/**
 * How far something has got (kit: Progress): a percentage, none while it can't be told
 * (indeterminate), past 100 when over a limit; a label shown above it with the percentage at its end.
 */

import { z } from 'zod';
import { int } from '../../kit/ista-types.ts';
import { defineComponent } from '../../kit/schema.ts';
import { tone } from '../../values/tone/tone.schema.ts';

export const progress = defineComponent('Progress', {
  value: int().nullable(),
  label: z.string().nullable(),
  tone: tone.default({ _type: 'Neutral' }),
});
