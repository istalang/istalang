/**
 * A grid's view: equal columns (layout/grid/columns.tsx), up to 4 when its box is wide, each cell a
 * size-class container.
 */

import { SIZE_CLASS } from '../../kit/styling/size-class.ts';
import { uiOf } from '../../kit/ui.ts';
import { gaps, readsAsNothing } from '../children.ts';
import { Columns } from './columns.tsx';
import { grid } from './grid.schema.ts';

export const gridUi = uiOf(grid, {
  view: ({ columns, gap, children }) => (
    <Columns cell={SIZE_CLASS} columns={columns} gap={gaps[gap._type]} most={4}>
      {children}
    </Columns>
  ),
  text: readsAsNothing,
});
