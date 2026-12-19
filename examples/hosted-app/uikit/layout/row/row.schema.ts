/** Small things side by side, wrapping when space runs out (kit: Row); never a page's columns. */

import { z } from 'zod';
import { enumOf } from '../../kit/ista-types.ts';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { align } from '../../values/align/align.schema.ts';
import { size } from '../../values/size/size.schema.ts';

export const justify = enumOf('Justify', ['Start', 'End', 'Between']);

export const row = defineComponent('Row', {
  gap: size.default({ _type: 'Sm' }),
  align: align.default({ _type: 'Center' }),
  justify: justify.default({ _type: 'Start' }),
  wrap: z.boolean().default(true),
  children: nested({ trailing: true }),
});
