/**
 * One choice from a few options, all visible (kit: RadioGroup), none until one is picked;
 * `orientation` Auto sets them side by side where the box is wide enough, stacked otherwise.
 */

import { z } from 'zod';
import { enumOf } from '../../../kit/ista-types.ts';
import { defineComponent } from '../../../kit/schema.ts';
import { option } from '../../../values/option/option.schema.ts';
import { field } from '../../field/field.schema.ts';

export const orientation = enumOf('Orientation', ['Auto', 'Vertical']);

export const radioGroup = defineComponent('RadioGroup', {
  ...field(z.string().nullable()),
  options: z.array(option),
  orientation: orientation.default({ _type: 'Auto' }),
});
