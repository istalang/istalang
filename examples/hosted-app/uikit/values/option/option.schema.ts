/**
 * The one option shape every picker takes (Select, RadioGroup, CheckboxGroup, SegmentedControl,
 * Steps, Tabs; kit-design.md §1), and a titled group of them for a long Select.
 */

import { z } from 'zod';
import { int, structOf } from '../../kit/ista-types.ts';
import { icon } from '../icon/icon.schema.ts';
import { choiceValue } from './choice-value.ts';

export const option = structOf('Option', {
  value: choiceValue(),
  label: z.string(),
  description: z.string().nullable(),
  icon: icon.nullable(),
  /** How many things it holds, shown as a count after its label (a tab's unread items). */
  count: int().nullable(),
});

export const optionGroup = structOf('OptionGroup', {
  group: z.string(),
  options: z.array(option),
});
