/** A table's view: its columns' heads, then its rows. */

import { uiOf } from '../../kit/ui.ts';
import { elementsOf, readsAsNothing } from '../children.ts';
import { table } from './table.schema.ts';

export const tableUi = uiOf(table, {
  view: ({ columns, children }) => (
    <table className="w-full text-left text-sm">
      <thead>
        <tr>
          {columns.map((column) => (
            <th className="border-slate-200 border-b py-1 font-medium" key={column}>
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{elementsOf(children)}</tbody>
    </table>
  ),
  text: readsAsNothing,
});
