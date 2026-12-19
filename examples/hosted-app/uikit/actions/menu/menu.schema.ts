/**
 * Actions that open from a trigger (kit: Menu): row actions, More, a person's menu. Its trigger is a
 * button with no action of its own (a Button or IconButton), which opens the menu; its items are
 * MenuItems, or MenuGroups of them, written as its trailing block. For choosing a value, a Select.
 */

import { enumOf } from '../../kit/ista-types.ts';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

/** Which edge of its trigger the menu lines up with. */
export const menuAlign = enumOf('MenuAlign', ['Start', 'End']);

export const menu = defineComponent('Menu', {
  trigger: nested(),
  align: menuAlign.default({ _type: 'End' }),
  items: nested({ trailing: true }),
});
