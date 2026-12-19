/**
 * Equal columns, the only way to put larger blocks side by side (kit: Grid): `columns` is the most
 * it shows, when its box is wide; it shows at most 2 when regular and 1 when compact. A child whose
 * `span` is Full takes the whole row; each cell sets the size class its contents read.
 */

import { int } from '../../kit/ista-types.ts';
import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { size } from '../../values/size/size.schema.ts';

/** The most columns a grid shows unless the view says otherwise (the kit's default). */
const GRID_COLUMNS = 2n;

export const grid = defineComponent('Grid', {
  columns: int().default(GRID_COLUMNS),
  gap: size.default({ _type: 'Md' }),
  children: nested({ trailing: true }),
});
