/** The props both choice groups share (radio-group/, checkbox-group/), drawn by one field group
 * (field-group.tsx), and their help. */

import { z } from 'zod';
import { option } from '../../values/option/option.schema.ts';
import { field, fieldDoc } from '../field/field.schema.ts';

/** A choice group's props, binding a value of `value`'s schema: the field's, and its options. */
export const fieldGroup = <T extends z.ZodType>(value: T) => ({
  ...field(value),
  options: z.array(option),
});

/** The help of each prop `fieldGroup` gives, for a group's doc to spread. */
export const fieldGroupDoc: Readonly<Record<keyof ReturnType<typeof fieldGroup>, string>> = {
  ...fieldDoc,
  label: 'What the group is called, above it, which a screen reader reads too.',
  disabled: 'Takes no pick; the marks dim.',
  readOnly: 'Takes no pick and dims the marks as `disabled` does, for a review step.',
  options: 'What to choose among (`Option`), in this order.',
};
