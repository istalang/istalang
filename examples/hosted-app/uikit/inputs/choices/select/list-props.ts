/**
 * What both selects take besides their field props (single-select/, multi-select/): their options
 * and how they are found, drawn by one picker (list-picker.tsx).
 *
 * - **`creatable` is for `String` selects only, and the type can't say so yet:** a type `match` on
 *   `V` (`Bool` for a `String`, else `false`) isn't proven `Inert` for an open `V`.
 */

import { z } from 'zod';
import { bind } from '../../../kit/props.ts';
import { option, optionGroup } from '../../../values/option/option.schema.ts';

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
