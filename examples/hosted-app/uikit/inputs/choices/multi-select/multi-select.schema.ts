/** Several values picked from a list, shown as removable tags (kit: Select `multiple`). */

import { z } from 'zod';
import { defineComponent } from '../../../kit/schema.ts';
import { field } from '../../field/field.schema.ts';
import { listProps } from '../single-select/single-select.schema.ts';

export const multiSelect = defineComponent('MultiSelect', {
  ...field(z.array(z.string())),
  ...listProps,
});
