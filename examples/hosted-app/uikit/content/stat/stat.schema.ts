/**
 * One number that matters (kit: Stat), formatted by the view; a change beside it reads good or bad
 * by the direction that is good for it.
 */

import { z } from 'zod';
import { enumOf, structOf } from '../../kit/ista-types.ts';
import { defineComponent } from '../../kit/schema.ts';

export const direction = enumOf('Direction', ['Up', 'Down']);

export const change = structOf('Change', { value: z.string(), direction, good: direction });

export const stat = defineComponent('Stat', {
  label: z.string(),
  value: z.string(),
  help: z.string().nullable(),
  change: change.nullable(),
});
