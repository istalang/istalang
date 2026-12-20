/**
 * A table's row (kit: Table): a cell per child, and its record's id, which a selection holds;
 * pressable as a whole; its `actions`, MenuItems, open from a More button at its end (kit: a
 * table's row actions).
 */

import { z } from 'zod';
import { action, nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const tableRow = defineComponent('TableRow', {
  id: z.string(),
  press: action({ optional: true }),
  actions: nested(),
  cells: nested({ trailing: true }),
});
