/**
 * Equal columns that narrow with their box: Grid's, which Form and DescriptionList draw through too,
 * and nothing else lays children side by side: as many as given when wide, at most 2 when regular, 1
 * when compact; each component caps what it may be given (`most`: Form 2, DescriptionList 3, Grid
 * 4). A child takes the whole row when its node's `span` is Full, or when it is a Section or a
 * Separator (a group's title, a line between groups, which never sit in one cell): read here once.
 */

import type { ReactNode } from 'react';
import { stepOf } from '../../kit/steps.ts';
import type { Child } from '../../kit/ui.ts';

/** Columns as the box widens, for 1 to 4 at most (the kit's size classes). */
const columnSteps = [
  'grid-cols-1',
  'grid-cols-1 @regular:grid-cols-2',
  'grid-cols-1 @regular:grid-cols-2 @wide:grid-cols-3',
  'grid-cols-1 @regular:grid-cols-2 @wide:grid-cols-4',
] as const satisfies readonly [string, ...string[]];

/** The components that always take a row of their own. */
const WHOLE_ROW: ReadonlySet<string> = new Set(['Section', 'Separator']);

/** Whether `child`'s node takes the whole row: a Section or Separator, or one whose span (an
 * input's, an item's) is Full. */
const spansRow = ({ node }: Child) =>
  WHOLE_ROW.has(node._type) ||
  (node as { readonly span?: { readonly _type: string } }).span?._type === 'Full';

export function Columns({
  columns,
  most,
  gap,
  cell = '',
  list = false,
  children,
}: {
  /** How many the view asks for, clamped to 1…`most`. */
  readonly columns: bigint;
  readonly most: 1 | 2 | 3 | 4;
  readonly gap: string;
  /** Each cell's own classes (a grid's cells set a size class). */
  readonly cell?: string;
  /** A description list: cells are its `dt`/`dd` groups. */
  readonly list?: boolean;
  readonly children: readonly Child[];
}): ReactNode {
  const Box = list ? 'dl' : 'div';
  const steps = columnSteps.slice(0, most) as unknown as readonly [string, ...string[]];
  return (
    <Box className={`grid ${stepOf(steps, columns)} ${gap}`}>
      {children.map((child) => (
        <div
          className={`min-w-0 ${cell} ${spansRow(child) ? 'col-span-full' : ''}`}
          key={child.path}
        >
          {child.element}
        </div>
      ))}
    </Box>
  );
}
