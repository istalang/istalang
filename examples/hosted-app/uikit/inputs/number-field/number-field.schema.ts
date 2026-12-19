/** A whole number; outside `min`..`max` it shows an error. */

import { z } from 'zod';
import { int } from '../../kit/ista-types.ts';
import { bind } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const numberField = defineComponent('NumberField', {
  label: z.string(),
  value: bind(int()),
  min: int().nullable(),
  max: int().nullable(),
});
