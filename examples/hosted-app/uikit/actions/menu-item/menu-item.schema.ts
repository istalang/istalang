/** One action in a menu (kit: MenuItem): pressed, it does its action and the menu closes. */

import { z } from 'zod';
import { action } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { icon } from '../../values/icon/icon.schema.ts';

export const menuItem = defineComponent('MenuItem', {
  label: z.string(),
  press: action(),
  icon: icon.nullable(),
  danger: z.boolean().default(false),
  disabled: z.boolean().default(false),
  /** The keys that do it too, as shown (`⌘E`); the app binds none. */
  shortcut: z.string().nullable(),
});
