/**
 * A table's view: its columns' heads (a sortable one toggles the sort), its rows, which read the
 * columns and the selection from the table (table-context.ts), the selection's actions while rows
 * are selected, its `empty` content when it has no row, and a pager (pagination.tsx) when it is
 * paged.
 *
 * - **It reads the box it sits in** (kit: Table's size classes): wide, every column; regular, a
 *   `Low` column hides; compact, each row is a card, its primary column its title and the others
 *   label and value pairs under it (the row's cells carry their column's header for that).
 */

import { ArrowDown, ArrowUp } from 'lucide-react';
import type { z } from 'zod';
import { buttonClass } from '../../actions/button/button.tsx';
import { type Drawn, uiOf } from '../../kit/ui.ts';
import { elementsOf, readsAsNothing } from '../../layout/children.ts';
import { Pager } from '../../navigation/pagination/pagination.tsx';
import type { align } from '../../values/align/align.schema.ts';
import { type column as columnSchema, type sort as sortSchema, table } from './table.schema.ts';
import { TableContext } from './table-context.ts';

type Column = z.output<typeof columnSchema>;

const CLEAR = 'Clear';

export const cellAligns: Readonly<Record<z.output<typeof align>['_type'], string>> = {
  Start: 'text-start',
  Center: 'text-center',
  End: 'text-end tabular-nums',
  Stretch: 'text-start',
  Baseline: 'text-start',
};

/** Which widths show a column of each priority: a low one hides below wide. */
export const shownBy: Readonly<Record<Column['priority']['_type'], string>> = {
  Primary: '',
  High: '',
  Low: '@regular:@max-wide:hidden',
};

type Sort = z.output<typeof sortSchema>;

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
      className={`border-hairline border-b px-3 py-2 font-mono font-medium text-badge text-ink-3 uppercase tracking-wider ${cellAligns[column.align._type]} ${shownBy[column.priority._type]}`}
    >
      {column.sortable && sort !== null ? (
        <button
          className="inline-flex items-center gap-1 uppercase hover:text-ink-1"
          onClick={() => sort.edit(sortedBy(sort.value, index))}
          type="button"
        >
          {column.header}
          <SortMark sorted={sorted} />
        </button>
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
  return (
    <TableContext.Provider value={{ columns, selection }}>
      <div className="flex flex-col gap-3">
        {selected ? (
          <div className="flex items-center gap-3 rounded-(--radius) bg-surface-container-low px-3 py-2 text-row">
            <span className="font-medium">{`${selection.value.length} selected`}</span>
            {elementsOf(selectionActions)}
            <button
              className={`${buttonClass('Ghost', 'Sm')} ms-auto`}
              onClick={() => selection.edit([])}
              type="button"
            >
              {CLEAR}
            </button>
          </div>
        ) : null}
        <table aria-busy={loading} className={tableClass}>
          <thead>
            <tr>
              {selection === null ? null : <th aria-label="Selected" className="w-10" />}
              {columns.map((column, index) => (
                <Head column={column} index={index} key={`${index}-${column.header}`} sort={sort} />
              ))}
              <th aria-label="Actions" className="w-10" />
            </tr>
          </thead>
          <tbody className={loading ? 'animate-pulse motion-reduce:animate-none' : ''}>
            {elementsOf(rows)}
          </tbody>
        </table>
        {rows.length === 0 && !loading ? elementsOf(empty) : null}
        {page === null ? null : <Pager page={page} pageSize={pageSize} total={total} />}
      </div>
    </TableContext.Provider>
  );
}

export const tableUi = uiOf(table, {
  view: (props) => <TableView {...props} />,
  text: readsAsNothing,
});
