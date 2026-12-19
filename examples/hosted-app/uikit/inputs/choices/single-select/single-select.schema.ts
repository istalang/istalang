/**
 * Picking from a list (kit: Select): one value (`select`, none until one is picked) or several
 * (`multiSelect`, choices/multi-select), two components since what each binds differs; both take
 * these props and draw through one view (select.tsx).
 *
 * - **Search** is typed into the list: by default once it holds more than 8 options (`searchable`
 *   none), always or never when set. With `search` bound, what is typed goes to the view, whose
 *   query gives its `options` (a server lookup); the list filters nothing itself then.
 * - **`creatable`** offers what was typed, when no option has it, as a value of its own.
 */

import { z } from 'zod';
import { bind } from '../../../kit/props.ts';
import { defineComponent } from '../../../kit/schema.ts';
import { option, optionGroup } from '../../../values/option/option.schema.ts';
import { field } from '../../field/field.schema.ts';

/** What a select takes besides its field props: its options and how they are found. */
export const listProps = {
  options: z.array(option).default([]),
  groups: z.array(optionGroup).default([]),
  searchable: z.boolean().nullable(),
  search: bind(z.string(), { optional: true }),
  creatable: z.boolean().default(false),
  placeholder: z.string().default('Choose…'),
  loading: z.boolean().default(false),
};

export const singleSelect = defineComponent('SingleSelect', {
  ...field(z.string().nullable()),
  ...listProps,
});
