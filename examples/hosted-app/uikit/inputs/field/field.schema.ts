/**
 * What every input is (the kit's field frame): a label, the value it binds, and the props every
 * input shares, declared once here and spread into each input's schema. The kit decides nothing
 * about a value's validity: `error` is the view's own message, `required` only draws the mark.
 */

import { z } from 'zod';
import { bind } from '../../kit/props.ts';
import { span } from '../../values/span/span.schema.ts';

/** An input's props, binding a value of `value`'s schema. */
export const field = <T extends z.ZodType>(value: T) => ({
  label: z.string(),
  value: bind(value),
  help: z.string().nullable(),
  error: z.string().nullable(),
  required: z.boolean().default(false),
  disabled: z.boolean().default(false),
  readOnly: z.boolean().default(false),
  span: span.default({ _type: 'Cell' }),
});
