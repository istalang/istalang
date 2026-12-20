/**
 * A switch between 2–5 short, equal options that changes what is shown at once (kit:
 * SegmentedControl): not a field, so no help or error; its label names it for screen readers, and
 * shows only when `showLabel`.
 */

import { z } from 'zod';
import { bind } from '../../../kit/props.ts';
import { defineComponent } from '../../../kit/schema.ts';
import { choiceValue } from '../../../values/option/choice-value.ts';
import { option } from '../../../values/option/option.schema.ts';

export const segmentedControl = defineComponent('SegmentedControl', {
  label: z.string(),
  value: bind(choiceValue()),
  options: z.array(option),
  showLabel: z.boolean().default(false),
  disabled: z.boolean().default(false),
});
