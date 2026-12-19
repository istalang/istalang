/**
 * A table row's view: a cell per child, aligned and shown by its column (table-context.ts); a box
 * toggling its id in the table's selection, if the table has one; the whole row pressable when it
 * has a press; its actions in a menu from a More button at its end.
 *
 * - Compact, the row is a card (table.tsx): its primary cell its title, each other cell under its
 *   column's header, which the cell carries for that.
 */

import { Ellipsis } from 'lucide-react';
import { useContext } from 'react';
import { Button } from 'react-aria-components';
import { buttonClass } from '../../actions/button/button.tsx';
import { MenuFrame } from '../../actions/menu/menu.tsx';
import { checkboxClass } from '../../inputs/choices/checkbox/checkbox.tsx';
import { type Drawn, uiOf } from '../../kit/ui.ts';
import { elementsOf, readsAsNothing } from '../../layout/children.ts';
import { cellAlign, shownBy } from '../table/table.tsx';
import { TableContext } from '../table/table-context.ts';
import { tableRow } from './table-row.schema.ts';

/** A row as a card when compact, a table row from regular. */
const rowClass =
  '@max-regular:flex @max-regular:flex-col @max-regular:gap-1 @max-regular:rounded-lg @max-regular:border @max-regular:border-hairline @max-regular:p-4 @max-regular:relative';

/** A cell compact: a label and value pair, the label its column's header; the primary one a title. */
const cellClass =
  'px-3 py-2.5 @max-regular:flex @max-regular:justify-between @max-regular:gap-3 @max-regular:p-0 @max-regular:text-start @max-regular:before:text-ink-3 @max-regular:before:text-sm @max-regular:before:content-[attr(data-label)]';

const primaryCellClass =
  '@max-regular:order-first @max-regular:font-semibold @max-regular:before:content-none';

function TableRowView({ id, press, actions, cells }: Drawn<typeof tableRow>) {
  const { columns, selection, rowActions } = useContext(TableContext);
  const selected = selection?.value.includes(id) ?? false;
  return (
    <tr
      className={`${rowClass} ${press === null ? '' : 'cursor-pointer [@media(hover:hover)]:hover:bg-surface-container-low'}`}
      data-selected={selected}
      onClick={press ?? undefined}
    >
      {selection === null ? null : (
        <td className="px-3 py-2.5 @max-regular:p-0">
          <input
            aria-label={`Select ${id}`}
            checked={selected}
            className={checkboxClass}
            onChange={() =>
              selection.edit(
                selected ? selection.value.filter((each) => each !== id) : [...selection.value, id],
              )
            }
            onClick={(event) => event.stopPropagation()}
            type="checkbox"
          />
        </td>
      )}
      {cells.map(({ path, element }, index) => {
        const column = columns[index];
        const primary = column?.priority._type === 'Primary';
        return (
          <td
            className={`${cellClass} ${primary ? primaryCellClass : ''} ${cellAlign(column?.align._type ?? 'Start')} ${shownBy[column?.priority._type ?? 'High']}`}
            data-label={column?.header}
            key={path}
          >
            {element}
          </td>
        );
      })}
      {rowActions ? (
        <td className="px-1 py-1.5 text-end @max-regular:absolute @max-regular:end-2 @max-regular:top-2">
          {actions.length === 0 ? null : (
            // biome-ignore lint/a11y/noStaticElementInteractions: keeps a press on the row's menu from pressing the row; the menu's button takes the keyboard
            // biome-ignore lint/a11y/useKeyWithClickEvents: as above
            <span onClick={(event) => event.stopPropagation()}>
              <MenuFrame
                items={elementsOf(actions)}
                trigger={
                  <Button aria-label="Row actions" className={buttonClass('Ghost', 'Sm')}>
                    <Ellipsis aria-hidden="true" className="size-[1.1em]" />
                  </Button>
                }
              />
            </span>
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
