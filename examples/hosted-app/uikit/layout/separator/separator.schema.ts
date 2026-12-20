/**
 * A thin line between groups when space alone isn't enough (kit: Separator), with a short `label`
 * on it ("or"); `Vertical` only inside a Row.
 */

import { z } from 'zod';
import { enumOf } from '../../kit/ista-types.ts';
import { defineComponent } from '../../kit/schema.ts';

export const orientation = enumOf('Orientation', ['Horizontal', 'Vertical']);

export const separator = defineComponent('Separator', {
  label: z.string().nullable(),
  orientation: orientation.default({ _type: 'Horizontal' }),
});
