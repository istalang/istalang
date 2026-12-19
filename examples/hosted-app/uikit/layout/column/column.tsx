/** A column's view: its children one below another. */

import { uiOf } from '../../kit/ui.ts';
import { elementsOf, readsAsNothing } from '../children.ts';
import { column } from './column.schema.ts';

export const columnUi = uiOf(column, {
  view: ({ children }) => <div className="flex flex-col gap-3">{elementsOf(children)}</div>,
  text: readsAsNothing,
});
