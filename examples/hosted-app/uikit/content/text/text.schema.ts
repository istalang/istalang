/**
 * Body copy and short values (kit: Text), plain translatable text: `muted` for secondary lines, a
 * tone for a status, `lines` clamping it with the whole text in a tooltip.
 */

import { z } from 'zod';
import { int } from '../../kit/ista-types.ts';
import { defineComponent } from '../../kit/schema.ts';
import { align } from '../../values/align/align.schema.ts';
import { size } from '../../values/size/size.schema.ts';
import { tone } from '../../values/tone/tone.schema.ts';

export const text = defineComponent('Text', {
  text: z.string(),
  size: size.default({ _type: 'Md' }),
  tone: tone.default({ _type: 'Neutral' }),
  muted: z.boolean().default(false),
  strong: z.boolean().default(false),
  lines: int().nullable(),
  align: align.default({ _type: 'Start' }),
});
