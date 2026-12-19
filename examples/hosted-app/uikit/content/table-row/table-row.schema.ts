/** A table's row, a cell per child. */

import { children } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const tableRow = defineComponent('TableRow', { children: children() });
