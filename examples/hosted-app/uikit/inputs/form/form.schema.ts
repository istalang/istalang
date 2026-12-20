/**
 * Fields laid out to be read top to bottom (kit: Form), and nothing more: the kit validates and
 * submits nothing (kit-design.md §1). Its fields sit in one or two columns, a field with
 * `span: Full` taking the whole row; `errors` are the form-wide messages its view gives, drawn above
 * the fields; its `actions` are ordinary buttons whose actions call the process.
 */

import { z } from 'zod';
import { int } from '../../kit/ista-types.ts';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const form = defineComponent('Form', {
  columns: int().default(1n),
  errors: z.array(z.string()).default([]),
  actions: nested(),
  children: nested({ trailing: true }),
});
