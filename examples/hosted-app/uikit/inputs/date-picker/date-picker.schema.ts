/**
 * A date, a date and time, or a range of dates (kit: DatePicker), as ISO 8601 text: a range is an
 * interval, `start/end`. Days outside `min`…`max`, and weekends when `noWeekends`, can't be picked.
 */

import { z } from 'zod';
import { enumOf } from '../../kit/ista-types.ts';
import { defineComponent } from '../../kit/schema.ts';
import { field } from '../field/field.schema.ts';

export const dateMode = enumOf('DateMode', ['Date', 'DateTime', 'Range']);

export const datePicker = defineComponent('DatePicker', {
  ...field(z.string()),
  mode: dateMode.default({ _type: 'Date' }),
  min: z.string().nullable(),
  max: z.string().nullable(),
  noWeekends: z.boolean().default(false),
});
