/** A row's view: its children side by side, wrapping. */

import { uiOf } from '../../kit/ui.ts';
import { elementsOf, readsAsNothing } from '../children.ts';
import { row } from './row.schema.ts';

export const rowUi = uiOf(row, {
  view: ({ children }) => (
    <div className="flex flex-wrap items-center gap-3">{elementsOf(children)}</div>
  ),
  text: readsAsNothing,
});
