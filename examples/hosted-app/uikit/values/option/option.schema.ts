/**
 * The one option shape every picker takes (Select, RadioGroup, CheckboxGroup, SegmentedControl,
 * Steps, Tabs; kit-design.md §1), and a titled group of them for a long Select.
 */

import { z } from 'zod';
import { structOf } from '../../kit/ista-types.ts';
import { icon } from '../icon/icon.schema.ts';

export const option = structOf('Option', {
  value: z.string(),
  label: z.string(),
  description: z.string().nullable(),
  icon: icon.nullable(),
});

export const optionGroup = structOf('OptionGroup', {
  group: z.string(),
  options: z.array(option),
});
