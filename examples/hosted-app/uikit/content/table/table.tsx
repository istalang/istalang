/**
 * A table's view: its columns' heads (a sortable one toggles the sort), its rows, which read the
 * columns and the selection from the table (table-context.ts), the selection's actions while rows
 * are selected, its `empty` content when it has no row, and a pager when it is paged.
 */

import type { z } from 'zod';
import { type Child, type Drawn, type Edited, uiOf } from '../../kit/ui.ts';
import { elementsOf, readsAsNothing } from '../../layout/children.ts';
import type { align } from '../../values/align/align.schema.ts';
import { Icon } from '../../values/icon/icon.tsx';
import { type sort as sortSchema, table } from './table.schema.ts';
import { TableContext } from './table-context.ts';

export const cellAligns: Readonly<Record<z.output<typeof align>['_type'], string>> = {
  Start: 'text-start',
  Center: 'text-center',
  End: 'text-end tabular-nums',
  Stretch: 'text-start',
  Baseline: 'text-start',
};

type Sort = z.output<typeof sortSchema>;

/** The sort after pressing column `index`'s head: by it ascending, then descending. */
const sortedBy = (current: Sort | undefined, index: number): Sort => ({
  column: BigInt(index),
  descending: current?.column === BigInt(index) ? !current.descending : false,
});

function Pager({
  page,
  pageSize,
  total,
}: {
  readonly page: Edited<bigint>;
  readonly pageSize: bigint;
  readonly total: bigint | null;
}) {
  const last = total === null ? null : (total + pageSize - 1n) / pageSize;
  return (
    <div className="flex items-center justify-end gap-2 text-sm">
      <button
        aria-label="Previous page"
        disabled={page.value <= 1n}
        onClick={() => page.edit(page.value - 1n)}
        type="button"
      >
        <Icon name="ChevronLeft" />
      </button>
      <span>{last === null ? `${page.value}` : `${page.value} / ${last}`}</span>
      <button
        aria-label="Next page"
        disabled={last !== null && page.value >= last}
        onClick={() => page.edit(page.value + 1n)}
        type="button"
      >
        <Icon name="ChevronRight" />
      </button>
    </div>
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
      <div className="flex flex-col gap-2">
        {selected ? (
          <div className="flex items-center gap-2 text-sm">
            <span>{`${selection.value.length} selected`}</span>
            {elementsOf(selectionActions)}
          </div>
        ) : null}
        <table aria-busy={loading} className="w-full text-left text-sm">
          <thead>
            <tr>
              {selection === null ? null : <th aria-label="Selected" />}
              {columns.map((column, index) => (
                <th
                  className={`border-slate-200 border-b py-1 font-medium ${cellAligns[column.align._type]}`}
                  key={`${index}-${column.header}`}
                >
                  {column.sortable && sort !== null ? (
                    <button onClick={() => sort.edit(sortedBy(sort.value, index))} type="button">
                      {column.header}
                    </button>
                  ) : (
                    column.header
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>{elementsOf(rows)}</tbody>
        </table>
        {rows.length === 0 && !loading ? elementsOf(empty as readonly Child[]) : null}
        {page === null ? null : <Pager page={page} pageSize={pageSize} total={total} />}
      </div>
    </TableContext.Provider>
  );
}

export const tableUi = uiOf(table, {
  view: (props) => <TableView {...props} />,
  text: readsAsNothing,
});
