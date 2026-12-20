/**
 * One choice from a few options, all visible (kit: RadioGroup), none until one is picked; laid out
 * side by side where the box is wide enough (`Auto`), or always `Stacked`.
 */

import { z } from 'zod';
import { enumOf } from '../../../kit/ista-types.ts';
import { defineComponent } from '../../../kit/schema.ts';
import { choiceValue } from '../../../values/option/choice-value.ts';
import { option } from '../../../values/option/option.schema.ts';
import { field } from '../../field/field.schema.ts';

export const choiceLayout = enumOf('ChoiceLayout', ['Auto', 'Stacked']);

export const radioGroup = defineComponent('RadioGroup', {
  ...field(choiceValue().nullable()),
  options: z.array(option),
  layout: choiceLayout.default({ _type: 'Auto' }),
});
