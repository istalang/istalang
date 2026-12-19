/**
 * Actions that open from a trigger (kit: Menu): row actions, More, a person's menu. Its trigger is a
 * button with no action of its own (a Button or IconButton), which opens the menu; its items are
 * MenuItems, or MenuGroups of them, written as its trailing block. It lines up with its trigger's
 * start or end (`align`: Start, else End). For choosing a value, a Select.
 */

import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { align } from '../../values/align/align.schema.ts';

export const menu = defineComponent('Menu', {
  trigger: nested(),
  align: align.default({ _type: 'End' }),
  items: nested({ trailing: true }),
});
