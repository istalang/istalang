/** A table row's view: a cell per child. */

import { uiOf } from '../../kit/ui.ts';
import { readsAsNothing } from '../children.ts';
import { tableRow } from './table-row.schema.ts';

export const tableRowUi = uiOf(tableRow, {
  view: ({ children }) => (
    <tr>
      {children.map(({ path, element }) => (
        <td className="py-1" key={path}>
          {element}
        </td>
      ))}
    </tr>
  ),
  text: readsAsNothing,
});
