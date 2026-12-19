/** A short label in a tone. */

import { z } from 'zod';
import { tone } from '../../content/tone/tone.schema.ts';
import { defineComponent } from '../../kit/schema.ts';

export const badge = defineComponent('Badge', {
  label: z.string(),
  tone: tone.default({ _type: 'Neutral' }),
});
