/**
 * Several independent picks from a visible list (kit: CheckboxGroup), its field props on the group;
 * in `columns` (1 or 2, one in a compact box).
 */

import { z } from 'zod';
import { int } from '../../../kit/ista-types.ts';
import { defineComponent } from '../../../kit/schema.ts';
import { choiceValue } from '../../../values/option/choice-value.ts';
import { option } from '../../../values/option/option.schema.ts';
import { field } from '../../field/field.schema.ts';

export const checkboxGroup = defineComponent('CheckboxGroup', {
  ...field(z.array(choiceValue())),
  options: z.array(option),
  columns: int().default(1n),
});
