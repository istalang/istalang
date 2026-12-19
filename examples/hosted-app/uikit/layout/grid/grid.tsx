/**
 * A grid's view: equal columns, as many as it is given when its box is wide, at most 2 when regular,
 * 1 when compact, each cell a size-class container. A child whose node has a Full `span` (an input,
 * which takes one) takes the whole row: the grid reads it off the node as it crossed.
 */

import type { Node } from '../../components.ts';
import { SIZE_CLASS } from '../../kit/size-class.ts';
import { stepOf } from '../../kit/steps.ts';
import { type Child, uiOf } from '../../kit/ui.ts';
import { gaps, readsAsNothing } from '../children.ts';
import { grid } from './grid.schema.ts';

/** Columns as the box widens, by the most the grid is given (1–4, kit/steps.ts). */
const columns = [
  'grid-cols-1',
  'grid-cols-1 @regular:grid-cols-2',
  'grid-cols-1 @regular:grid-cols-2 @wide:grid-cols-3',
  'grid-cols-1 @regular:grid-cols-2 @wide:grid-cols-4',
] as const satisfies readonly [string, ...string[]];

/** Whether `child`'s node takes the whole row: one with a span (an input's) that is Full. */
const spansRow = ({ node }: Child) => {
  const drawn = node as Node;
  return 'span' in drawn && drawn.span._type === 'Full';
};

export const gridUi = uiOf(grid, {
  view: ({ columns: most, gap, children }) => (
    <div className={`grid ${stepOf(columns, most)} ${gaps[gap._type]}`}>
      {children.map((child) => (
        <div
          className={`min-w-0 ${SIZE_CLASS} ${spansRow(child) ? 'col-span-full' : ''}`}
          key={child.path}
        >
          {child.element}
        </div>
      ))}
    </div>
  ),
  text: readsAsNothing,
});
