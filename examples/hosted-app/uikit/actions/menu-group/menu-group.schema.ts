/** Menu items that belong together (kit: a menu's group), under a title if given, set apart by a line. */

import { z } from 'zod';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const menuGroup = defineComponent('MenuGroup', {
  title: z.string().nullable(),
  items: nested({ trailing: true }),
});
