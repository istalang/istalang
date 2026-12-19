/**
 * A table's row (kit: Table): a cell per child, and its record's id, which a selection holds;
 * pressable as a whole.
 */

import { z } from 'zod';
import { action, nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const tableRow = defineComponent('TableRow', {
  id: z.string(),
  press: action({ optional: true }),
  cells: nested({ trailing: true }),
});
