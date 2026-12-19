/** A titled part of a page, on the page's background (kit: Section), collapsible by its title. */

import { z } from 'zod';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const section = defineComponent('Section', {
  title: z.string().nullable(),
  description: z.string().nullable(),
  actions: nested(),
  collapsible: z.boolean().default(false),
  defaultOpen: z.boolean().default(true),
  children: nested({ trailing: true }),
});
