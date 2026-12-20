/** Read by layout/grid/columns.tsx, which Grid, Form and DescriptionList all draw through. */

import { enumOf } from '../../kit/ista-types.ts';
import { REGULAR_FROM } from '../../kit/styling/size-class.ts';

export const span = enumOf('Span', ['Cell', 'Full'], {
  about:
    'How much of the row of a `grid`, `form` or `descriptionList` a child takes, which an input or a `descriptionItem` says of itself.',
  members: {
    Cell: 'Its own cell: one column of the row.',
    Full: `The whole row, across every column. With one column (a compact box, under ${REGULAR_FROM} px wide) every child takes the row anyway.`,
  },
});
