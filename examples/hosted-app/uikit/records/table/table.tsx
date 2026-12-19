/**
 * A table's view: its columns' heads (a sortable one toggles the sort), its rows, which read the
 * columns and the selection from the table (table-context.ts), the selection's actions while rows
 * are selected, then what every collection draws below (collection.tsx): `empty`, a pager.
 *
 * - **It reads the box it sits in** (kit: Table's size classes): wide, every column; regular, a
 *   `Low` column hides; compact, each row is a card, its primary column its title and its other
 *   shown columns label and value pairs under it (the row's cells carry their column's header).
 * - **It is a bordered box** (header on the muted fill, rows between hairlines); loading with no rows
 *   it draws pulsing cells, one per column; with none, only its `empty` content, boxed alike.
 * - **A selection has a head**: a box selecting every row shown, or none once all are.
 * - **Compact, its sort is a menu** above its cards (its heads are hidden there): the sortable
 *   columns, the sorted one marked, picking one sorting by it as pressing its head would.
 */

import { ArrowDown, ArrowUp } from 'lucide-react';
import { Button, MenuItem } from 'react-aria-components';
import type { z } from 'zod';
import { buttonClass, focusRing } from '../../actions/button/button.tsx';
import { CloseButton } from '../../actions/glyph-buttons.tsx';
import { MenuFrame } from '../../actions/menu/menu.tsx';
import { menuItemClass } from '../../actions/menu-item/menu-item.tsx';
import { isNode } from '../../components.ts';
import { LoadingLine } from '../../feedback/loading-lines.tsx';
import { markClass } from '../../inputs/field/control.ts';
import { type Child, type Drawn, uiOf } from '../../kit/ui.ts';
import { elementsOf, readsAsNothing } from '../../layout/children.ts';
import type { align } from '../../values/align/align.schema.ts';
import { textAligns } from '../../values/align/align.ts';
import { CollectionFoot } from '../collection/collection.tsx';
import { table, type tableColumn, type tableSort } from './table.schema.ts';
import { TableContext } from './table-context.ts';

type Column = z.output<typeof tableColumn>;

const CLEAR = 'Clear selection';
const SORT_BY = 'Sort by';

/** How many rows of pulsing cells stand in for rows not loaded yet. */
const LOADING_ROWS = ['first', 'second', 'third'] as const;

/** How a column lines its cells up: as text does, an end column's figures tabular too. */
export const cellAlign = (aligned: z.output<typeof align>['_type']) =>
  aligned === 'End' ? `${textAligns.End} tabular-nums` : textAligns[aligned];

/** Which widths show a column of each priority: a low one hides below wide, a compact card too
 * (marked important: a compact card's cells are `flex`, which would outrank it). */
export const shownBy: Readonly<Record<Column['priority']['_type'], string>> = {
  Primary: '',
  High: '',
  Low: '@max-wide:hidden!',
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

/** The ids of the rows shown. */
const idsOf = (rows: readonly Child[]) =>
  rows.flatMap(({ node }) => (isNode(node, 'TableRow') ? [node.id] : []));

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
  'w-full border-separate border-spacing-0 text-base',
  '@max-regular:[&_thead]:hidden @max-regular:[&_tbody]:flex @max-regular:[&_tbody]:flex-col @max-regular:[&_tbody]:gap-2',
  '@regular:overflow-hidden @regular:rounded-lg @regular:border @regular:border-hairline @regular:bg-surface-elevated',
  '@regular:[&_tbody_td]:border-hairline @regular:[&_tbody_td]:border-t',
  '[&_tbody_tr]:transition-colors motion-reduce:[&_tbody_tr]:transition-none',
  '[&_tbody_tr[data-selected=true]]:bg-panel',
].join(' ');

/** A head cell's look: mono capitals on the muted fill. */
const headClass =
  'h-9.5 bg-panel px-3.5 font-medium font-mono text-ink-2 text-micro uppercase tracking-[0.12em] whitespace-nowrap';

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
      className={`${headClass} ${cellAlign(column.align._type)} ${shownBy[column.priority._type]} ${widths[column.width._type]}`}
    >
      {column.sortable && sort !== null ? (
        <Button
          className={`inline-flex items-center gap-1 uppercase tracking-[0.12em] hover:text-ink-1 ${focusRing}`}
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

/** The selection's head: a box selecting every row shown, or none once all are. */
function SelectAll({
  selection,
  ids,
}: {
  readonly selection: NonNullable<Drawn<typeof table>['selection']>;
  readonly ids: readonly string[];
}) {
  const all = ids.length > 0 && ids.every((id) => selection.value.includes(id));
  const some = !all && ids.some((id) => selection.value.includes(id));
  return (
    <th className={`${headClass} w-11`}>
      <input
        aria-label="Select all"
        checked={all}
        className={markClass}
        onChange={() =>
          selection.edit(
            all
              ? selection.value.filter((id) => !ids.includes(id))
              : [...new Set([...selection.value, ...ids])],
          )
        }
        ref={(box) => {
          if (box !== null) {
            box.indeterminate = some;
          }
        }}
        type="checkbox"
      />
    </th>
  );
}

/** A compact table's sort: a menu of its sortable columns. */
function CompactSort({
  columns,
  sort,
}: {
  readonly columns: readonly Column[];
  readonly sort: Drawn<typeof table>['sort'];
}) {
  const sortable = columns.flatMap((column, index) => (column.sortable ? [{ column, index }] : []));
  if (sort === null || sortable.length === 0) {
    return null;
  }
  const sortedColumn = columns[Number(sort.value.column)];
  return (
    <div className="@regular:hidden">
      <MenuFrame
        align="Start"
        items={sortable.map(({ column, index }) => (
          <MenuItem
            className={menuItemClass(false)}
            id={String(index)}
            key={index}
            onAction={() => sort.edit(sortedBy(sort.value, index))}
            textValue={column.header}
          >
            <span className="flex-1">{column.header}</span>
            <SortMark sorted={BigInt(index) === sort.value.column ? sort.value : undefined} />
          </MenuItem>
        ))}
        trigger={
          <Button className={buttonClass('Ghost', 'Sm')}>
            {`${SORT_BY} ${sortedColumn?.header ?? ''}`}
            <SortMark sorted={sort.value} />
          </Button>
        }
      />
    </div>
  );
}

/** Rows of pulsing cells, one per column, while rows load (compact, cards of pulsing lines). */
function LoadingRows({ cells }: { readonly cells: number }) {
  return LOADING_ROWS.map((row) => (
    <tr
      className="@max-regular:flex @max-regular:flex-col @max-regular:gap-2 @max-regular:rounded-lg @max-regular:border @max-regular:border-hairline @max-regular:p-3.5"
      key={row}
    >
      {Array.from({ length: cells }, (_, cell) => (
        <td className="px-3.5 py-3 @max-regular:p-0" key={cell}>
          <LoadingLine />
        </td>
      ))}
    </tr>
  ));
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
  const cells = columns.length + (selection === null ? 0 : 1) + (rowActions ? 1 : 0);
  return (
    <TableContext.Provider value={{ columns, selection, rowActions }}>
      <div className="flex flex-col gap-3">
        {selected ? (
          <div className="flex items-center gap-3 rounded-(--radius) bg-ink-1 py-1.5 ps-4 pe-2 text-canvas text-row">
            <span className="font-medium">{`${selection.value.length} selected`}</span>
            {elementsOf(selectionActions)}
            <span className="ms-auto">
              <CloseButton compact={true} label={CLEAR} press={() => selection.edit([])} />
            </span>
          </div>
        ) : null}
        {rows.length === 0 ? null : <CompactSort columns={columns} sort={sort} />}
        {rows.length === 0 && !loading ? null : (
          <table aria-busy={loading} className={tableClass}>
            <thead>
              <tr>
                {selection === null ? null : <SelectAll ids={idsOf(rows)} selection={selection} />}
                {columns.map((column, index) => (
                  <Head
                    column={column}
                    index={index}
                    key={`${index}-${column.header}`}
                    sort={sort}
                  />
                ))}
                {rowActions ? <th aria-label="Actions" className={`${headClass} w-12`} /> : null}
              </tr>
            </thead>
            <tbody className={loading ? 'motion-safe:animate-pulse' : ''}>
              {rows.length === 0 ? <LoadingRows cells={cells} /> : elementsOf(rows)}
            </tbody>
          </table>
        )}
        <CollectionFoot
          empty={empty}
          loading={loading}
          placeholder={false}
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
