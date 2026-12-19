/**
 * A table's view: its columns' heads (a sortable one toggles the sort), its rows, which read the
 * columns and the selection from the table (table-context.ts), the selection's actions while rows
 * are selected, then what every collection draws below (collection.tsx): `empty`, a pager.
 *
 * - **It reads the box it sits in** (kit: Table's size classes): wide, every column; regular, a
 *   `Low` column hides; compact, each row is a card, its primary column its title and the others
 *   label and value pairs under it (the row's cells carry their column's header for that).
 */

import { ArrowDown, ArrowUp } from 'lucide-react';
import { Button } from 'react-aria-components';
import type { z } from 'zod';
import { buttonClass, focusRing } from '../../actions/button/button.tsx';
import { isNode } from '../../components.ts';
import { type Child, type Drawn, uiOf } from '../../kit/ui.ts';
import { elementsOf, readsAsNothing } from '../../layout/children.ts';
import type { align } from '../../values/align/align.schema.ts';
import { textAligns } from '../../values/align/align.ts';
import { CollectionFoot } from '../collection/collection.tsx';
import { table, type tableColumn, type tableSort } from './table.schema.ts';
import { TableContext } from './table-context.ts';

type Column = z.output<typeof tableColumn>;

const CLEAR = 'Clear';

/** How a column lines its cells up: as text does, an end column's figures tabular too. */
export const cellAlign = (aligned: z.output<typeof align>['_type']) =>
  aligned === 'End' ? `${textAligns.End} tabular-nums` : textAligns[aligned];

/** Which widths show a column of each priority: a low one hides below wide. */
export const shownBy: Readonly<Record<Column['priority']['_type'], string>> = {
  Primary: '',
  High: '',
  Low: '@regular:@max-wide:hidden',
};

/** How wide a column is, relative to the table, never in pixels (the kit's rule): a narrow one
 * shrinks to its content, a wide one takes the larger share. */
const widths: Readonly<Record<Column['width']['_type'], string>> = {
  Auto: '',
  Narrow: 'w-0 whitespace-nowrap',
  Wide: 'w-2/5',
};

type Sort = z.output<typeof tableSort>;

/** Whether `row` has actions (a TableRow's tag names its component). */
const hasActions = ({ node }: Child) => isNode(node, 'TableRow') && node.actions.length > 0;

/** The sort after pressing column `index`'s head: by it ascending, then descending. */
const sortedBy = (current: Sort | undefined, index: number): Sort => ({
  column: BigInt(index),
  descending: current?.column === BigInt(index) ? !current.descending : false,
});

/** How a head tells assistive technology its column's sort. */
const sortOf = (sorted: Sort | undefined) => {
  if (sorted === undefined) {
    return;
  }
  return sorted.descending ? 'descending' : 'ascending';
};

/** A head's sort mark: which way its column sorts, if it does. */
function SortMark({ sorted }: { readonly sorted: Sort | undefined }) {
  if (sorted === undefined) {
    return null;
  }
  const Mark = sorted.descending ? ArrowDown : ArrowUp;
  return <Mark aria-hidden="true" className="size-[1em]" />;
}

/**
 * The table's frame: compact, its rows are blocks (cards) and its heads hidden; from regular, a
 * table with pinned heads, rows answering the pointer and a selected row outranking that.
 */
const tableClass = [
  'w-full border-separate border-spacing-0 text-row',
  '@max-regular:[&_thead]:hidden @max-regular:[&_tbody]:flex @max-regular:[&_tbody]:flex-col @max-regular:[&_tbody]:gap-3',
  '@regular:[&_thead_th]:sticky @regular:[&_thead_th]:top-0 @regular:[&_thead_th]:bg-canvas',
  '@regular:[&_tbody_td]:border-hairline-faint @regular:[&_tbody_td]:border-b',
  '[&_tbody_tr]:transition-colors motion-reduce:[&_tbody_tr]:transition-none',
  '[&_tbody_tr[data-selected=true]]:bg-accent/12',
].join(' ');

function Head({
  column,
  index,
  sort,
}: {
  readonly column: Column;
  readonly index: number;
  readonly sort: Drawn<typeof table>['sort'];
}) {
  const sorted = sort?.value.column === BigInt(index) ? sort.value : undefined;
  return (
    <th
      aria-sort={sortOf(sorted)}
      className={`border-hairline border-b px-3 py-2 font-mono font-medium text-badge text-ink-3 uppercase tracking-wider ${cellAlign(column.align._type)} ${shownBy[column.priority._type]} ${widths[column.width._type]}`}
    >
      {column.sortable && sort !== null ? (
        <Button
          className={`inline-flex items-center gap-1 uppercase hover:text-ink-1 ${focusRing}`}
          onPress={() => sort.edit(sortedBy(sort.value, index))}
        >
          {column.header}
          <SortMark sorted={sorted} />
        </Button>
      ) : (
        column.header
      )}
    </th>
  );
}

function TableView(props: Drawn<typeof table>) {
  const {
    columns,
    selection,
    selectionActions,
    sort,
    page,
    pageSize,
    total,
    loading,
    empty,
    rows,
  } = props;
  const selected = selection !== null && selection.value.length > 0;
  const rowActions = rows.some(hasActions);
  return (
    <TableContext.Provider value={{ columns, selection, rowActions }}>
      <div className="flex flex-col gap-3">
        {selected ? (
          <div className="flex items-center gap-3 rounded-(--radius) bg-surface-container-low px-3 py-2 text-row">
            <span className="font-medium">{`${selection.value.length} selected`}</span>
            {elementsOf(selectionActions)}
            <Button
              className={`${buttonClass('Ghost', 'Sm')} ms-auto`}
              onPress={() => selection.edit([])}
            >
              {CLEAR}
            </Button>
          </div>
        ) : null}
        <table aria-busy={loading} className={tableClass}>
          <thead>
            <tr>
              {selection === null ? null : <th aria-label="Selected" className="w-10" />}
              {columns.map((column, index) => (
                <Head column={column} index={index} key={`${index}-${column.header}`} sort={sort} />
              ))}
              {rowActions ? <th aria-label="Actions" className="w-10" /> : null}
            </tr>
          </thead>
          <tbody className={loading ? 'animate-pulse motion-reduce:animate-none' : ''}>
            {elementsOf(rows)}
          </tbody>
        </table>
        <CollectionFoot
          empty={empty}
          loading={loading}
          page={page}
          pageSize={pageSize}
          records={rows.length}
          total={total}
        />
      </div>
    </TableContext.Provider>
  );
}

export const tableUi = uiOf(table, {
  view: (props) => <TableView {...props} />,
  text: readsAsNothing,
});
