/**
 * A whole number (kit: NumberInput), formatted as a number, money or a percentage; `min` and `max`
 * hold what is typed within them, `stepper` adds − and +.
 */

import { z } from 'zod';
import { enumOf, int } from '../../kit/ista-types.ts';
import { defineComponent } from '../../kit/schema.ts';
import { field } from '../field/field.schema.ts';

export const numberFormat = enumOf('NumberFormat', ['Number', 'Currency', 'Percent']);

export const numberInput = defineComponent('NumberInput', {
  ...field(int()),
  format: numberFormat.default({ _type: 'Number' }),
  currency: z.string().nullable(),
  min: int().nullable(),
  max: int().nullable(),
  step: int().default(1n),
  unit: z.string().nullable(),
  stepper: z.boolean().default(false),
});
