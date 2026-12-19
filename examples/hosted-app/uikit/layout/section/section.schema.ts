/** A group of children, under a title if it has one. */

import { z } from 'zod';
import { children } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const section = defineComponent('Section', {
  title: z.string().nullable(),
  children: children(),
});
