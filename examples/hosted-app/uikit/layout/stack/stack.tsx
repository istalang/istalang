/** A stack's view: its children in a column. */

import { uiOf } from '../../kit/ui.ts';
import { crossAligns, elementsOf, gaps, readsAsNothing } from '../children.ts';
import { stack } from './stack.schema.ts';

export const stackUi = uiOf(stack, {
  view: ({ gap, align, children }) => (
    <div className={`flex flex-col ${gaps[gap._type]} ${crossAligns[align._type]}`}>
      {elementsOf(children)}
    </div>
  ),
  text: readsAsNothing,
});
