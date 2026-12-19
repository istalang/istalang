/** A row's view: its children side by side, wrapping unless told not to. */

import type { z } from 'zod';
import { uiOf } from '../../kit/ui.ts';
import type { justify } from '../../values/justify/justify.schema.ts';
import { crossAligns, elementsOf, gaps, readsAsNothing } from '../children.ts';
import { row } from './row.schema.ts';

const justifies: Readonly<Record<z.output<typeof justify>['_type'], string>> = {
  Start: 'justify-start',
  End: 'justify-end',
  Between: 'justify-between',
};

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
