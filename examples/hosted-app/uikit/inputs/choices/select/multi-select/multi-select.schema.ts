/** Several values picked from a list, shown as removable tags (kit: Select `multiple`). */

import { z } from 'zod';
import { choiceValue } from '../../../../kit/ista-types.ts';
import { defineComponent } from '../../../../kit/schema.ts';
import { field } from '../../../field/field.schema.ts';
import { listProps } from '../list-props.ts';

export const multiSelect = defineComponent('MultiSelect', {
  ...field(z.array(choiceValue())),
  ...listProps,
});
