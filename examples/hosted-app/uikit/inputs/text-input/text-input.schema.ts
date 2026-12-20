/**
 * One line of text (kit: TextInput); `maxLength` stops typing at the limit, `search` adds the
 * search icon and a clear button.
 */

import { z } from 'zod';
import { enumOf, int } from '../../kit/ista-types.ts';
import { defineComponent } from '../../kit/schema.ts';
import { field } from '../field/field.schema.ts';

export const textKind = enumOf('TextKind', ['Text', 'Email', 'Phone', 'Url', 'Password']);

export const textInput = defineComponent('TextInput', {
  ...field(z.string()),
  kind: textKind.default({ _type: 'Text' }),
  placeholder: z.string().nullable(),
  maxLength: int().nullable(),
  search: z.boolean().default(false),
});
