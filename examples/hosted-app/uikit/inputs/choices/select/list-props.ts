/**
 * What both selects take besides their field props (single-select/, multi-select/): their options
 * and how they are found, drawn by one picker (list-picker.tsx).
 *
 * - **Search** is typed into the list: by default once it holds more than 8 options (`searchable`
 *   none), always or never when set. With `search` bound, what is typed goes to the view, whose
 *   query gives its `options` (a server lookup); the list filters nothing itself then.
 * - **`creatable`** offers what was typed, when no option has it, as a value of its own; it needs
 *   typing, so a creatable list is always searchable. What it adds is the text typed, so only a
 *   select of `String` values gains one: any other value's state refuses text it can't decode, and
 *   nothing is added. The type can't say so yet: a type `match` on `V` (`Bool` for a `String`, else
 *   `false`) isn't proven `Inert` for an open `V`.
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
