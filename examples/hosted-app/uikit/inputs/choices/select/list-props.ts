/**
 * What both selects take besides their field props (single-select/, multi-select/): their options
 * and how they are found, drawn by one picker (list-picker.tsx).
 *
 * - **`creatable` is for `String` selects only, and the type can't say so yet:** a type `match` on
 *   `V` (`Bool` for a `String`, else `false`) isn't proven `Inert` for an open `V`.
 */

import { z } from 'zod';
import { editable } from '../../../kit/props.ts';
import { option, optionGroup } from '../../../values/option/option.schema.ts';

/** What a select takes besides its field props: its options and how they are found. */
export const listProps = {
  options: z.array(option).default([]),
  groups: z.array(optionGroup).default([]),
  searchable: z.boolean().nullable(),
  search: editable(z.string(), { optional: true }),
  creatable: z.boolean().default(false),
  placeholder: z.string().default('Choose…'),
  loading: z.boolean().default(false),
};

/** How many options a list holds before it is searchable unasked (`searchable` left none). */
export const SEARCHABLE_PAST = 8;

/** The help of the props both selects describe alike, for a select's doc to spread. */
export const listDoc = {
  options: 'What to choose among (`Option`), listed before `groups`.',
  groups: 'Options under titles (`OptionGroup`), listed after `options`: for a long list.',
  searchable: `Whether the list has a search box: \`none\` leaves it to the list's size (past ${SEARCHABLE_PAST} options), \`false\` can't switch off a search that \`search\` or \`creatable\` asks for.`,
  search:
    'A state to bind what is typed to, for a lookup the page does itself: the list then shows exactly the `options` given back. Makes the list searchable.',
  creatable:
    'Offers what was typed, when no option has it, as a value of its own (`String` selects only). Makes the list searchable.',
} satisfies Partial<Record<keyof typeof listProps, string>>;
