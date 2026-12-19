/**
 * A table row's view: a cell per child, aligned by its column (table-context.ts); a box toggling its
 * id in the table's selection, if the table has one; the whole row pressable when it has a press.
 */

import { useContext } from 'react';
import { type Drawn, uiOf } from '../../kit/ui.ts';
import { readsAsNothing } from '../../layout/children.ts';
import { cellAligns } from '../table/table.tsx';
import { TableContext } from '../table/table-context.ts';
import { tableRow } from './table-row.schema.ts';

function TableRowView({ id, press, cells }: Drawn<typeof tableRow>) {
  const { columns, selection } = useContext(TableContext);
  const selected = selection?.value.includes(id) ?? false;
  return (
    <tr
      className={press === null ? '' : 'cursor-pointer hover:bg-slate-50'}
      onClick={press ?? undefined}
    >
      {selection === null ? null : (
        <td className="py-1">
          <input
            aria-label={`Select ${id}`}
            checked={selected}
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
      {cells.map(({ path, element }, index) => (
        <td className={`py-1 ${cellAligns[columns[index]?.align._type ?? 'Start']}`} key={path}>
          {element}
        </td>
      ))}
    </tr>
  );
}

export const tableRowUi = uiOf(tableRow, {
  view: (props) => <TableRowView {...props} />,
  text: readsAsNothing,
});
