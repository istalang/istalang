/**
 * A table row's view: a cell per child, aligned and shown by its column (table-context.ts); a box
 * toggling its id in the table's selection, if the table has one; the whole row pressable when it
 * has a press; its actions in a menu from a More button at its end.
 *
 * - Compact, the row is a card (table.tsx): its primary cell its title, between its selection box
 *   at its start and its menu at its end, each other cell a label and value pair, the label its
 *   column's header, which the cell carries for that.
 * - **A pressable row is pressed anywhere on it** through its primary cell (stretched-press.tsx),
 *   so it stays a row of the table, its box and its menu controls of their own.
 */

import { useContext } from 'react';
import { MoreButton } from '../../actions/glyph-buttons.tsx';
import { MenuFrame } from '../../actions/menu/menu.tsx';
import { markClass } from '../../inputs/field/control.ts';
import { type Drawn, uiOf } from '../../kit/ui.ts';
import { elementsOf, readsAsNothing } from '../../layout/children.ts';
import { toggled } from '../../values/toggled.ts';
import { cellAlign, shownBy } from '../table/table.tsx';
import { aboveStretchedPress, StretchedPress } from '../stretched-press.tsx';
import { TableContext } from '../table/table-context.ts';
import { tableRow } from './table-row.schema.ts';

/** A row as a card when compact, a table row from regular. */
const rowClass = `relative @max-regular:flex @max-regular:flex-col @max-regular:gap-1.5 @max-regular:rounded-lg @max-regular:border @max-regular:border-hairline @max-regular:bg-surface-elevated @max-regular:px-3.5 @max-regular:py-3`;

/** A cell compact: a label and value pair on one baseline, the label its column's header; the
 * primary one a title. */
const cellClass =
  'px-3.5 py-3 @max-regular:flex @max-regular:items-baseline @max-regular:justify-between @max-regular:gap-3 @max-regular:p-0 @max-regular:text-end @max-regular:text-row @max-regular:before:text-ink-2 @max-regular:before:content-[attr(data-label)]';

const primaryCellClass =
  '@max-regular:order-first @max-regular:min-h-6 @max-regular:font-semibold @max-regular:text-base @max-regular:text-start @max-regular:before:content-none';

/** Room a compact card leaves for its selection box at its start and its menu at its end. */
const besideTitle = (selectable: boolean, menu: boolean) =>
  `${selectable ? '@max-regular:ps-7' : ''} ${menu ? '@max-regular:pe-9' : ''}`;

function TableRowView({ id, press, actions, cells }: Drawn<typeof tableRow>) {
  const { columns, selection, rowActions } = useContext(TableContext);
  const selected = selection?.value.includes(id) ?? false;
  return (
    <tr
      className={`${rowClass} ${press === null ? '' : 'cursor-pointer [@media(hover:hover)]:hover:bg-panel'}`}
      data-selected={selected}
    >
      {selection === null ? null : (
        <td className={`${aboveStretchedPress} w-11 px-3.5 py-3 @max-regular:absolute @max-regular:start-3.5 @max-regular:top-3.5 @max-regular:w-auto @max-regular:p-0`}>
          <input
            aria-label={`Select ${id}`}
            checked={selected}
            className={markClass}
            onChange={() => selection.edit(toggled(selection.value, id, !selected))}
            type="checkbox"
          />
        </td>
      )}
      {cells.map(({ path, element }, index) => {
        const column = columns[index];
        const primary = column?.priority._type === 'Primary';
        return (
          <td
            className={`${cellClass} ${primary ? `${primaryCellClass} ${besideTitle(selection !== null, rowActions)}` : ''} ${cellAlign(column?.align._type ?? 'Start')} ${shownBy[column?.priority._type ?? 'High']}`}
            data-label={column?.header}
            key={path}
          >
            {primary && press !== null ? (
              <StretchedPress press={press}>
                {element}
              </StretchedPress>
            ) : (
              element
            )}
          </td>
        );
      })}
      {rowActions ? (
        <td
          className={`${aboveStretchedPress} w-12 px-1.5 py-1.5 text-end @max-regular:absolute @max-regular:end-2 @max-regular:top-2 @max-regular:w-auto`}
        >
          {actions.length === 0 ? null : (
            <MenuFrame
              items={elementsOf(actions)}
              trigger={<MoreButton label="Row actions" size="Sm" />}
            />
          )}
        </td>
      ) : null}
    </tr>
  );
}

export const tableRowUi = uiOf(tableRow, {
  view: (props) => <TableRowView {...props} />,
  text: readsAsNothing,
});
