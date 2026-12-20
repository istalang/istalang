/** A row's view: its children side by side, wrapping unless told not to. */

import { uiOf } from '../../kit/ui.ts';
import { justifies } from '../../values/justify/justify.ts';
import { crossAligns, elementsOf, gaps, readsAsNothing } from '../children.ts';
import { row } from './row.schema.ts';

export const rowUi = uiOf(row, {
  view: ({ gap, align, justify: justified, wrap, children }) => (
    <div
      className={`flex ${wrap ? 'flex-wrap' : 'flex-nowrap'} ${gaps[gap._type]} ${crossAligns[align._type]} ${justifies[justified._type]}`}
    >
      {elementsOf(children)}
    </div>
  ),
  text: readsAsNothing,
});
