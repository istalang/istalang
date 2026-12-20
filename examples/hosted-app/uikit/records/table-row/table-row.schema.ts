/** TableRow's props and help. */

import { z } from 'zod';
import { action, nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { REGULAR_FROM } from '../../kit/styling/size-class.ts';

export const tableRow = defineComponent(
  'TableRow',
  {
    id: z.string(),
    press: action({ optional: true }),
    actions: nested(),
    cells: nested({ trailing: true }),
  },
  {
    doc: {
      shows:
        "One record of a `table`: a cell per child, each under its column in order, and the record's `id`.",
      behaves: `A cell lines up and hides as its column says. From ${REGULAR_FROM} px wide the row is a table row; under it a card, its \`Primary\` cell the title and the others labelled pairs, with the selection checkbox at the card's start and the actions menu at its end. A selected row is filled. With a \`press\`, the row fills on hover where a pointer hovers and pressing anywhere on it runs the press, through its \`Primary\` cell, whose text is the button; the checkbox and the actions menu stay controls of their own. \`actions\` open from a More button at the row's end; once any row has actions, every row keeps that column.`,
      use: "Only inside `table`, one per record, with as many cells as the table has columns, in order. Give each row the record's own `id`, which stays the same when the rows reload. Put the one thing a row does when pressed, such as opening the record, in `press`, and the rest in `actions`.",
      notes:
        "`press` runs through the `Primary` column's cell, so a pressable row needs a column with `ColumnPriority.Primary`; without one, it fills on hover but pressing it does nothing. A cell beyond the columns has no head and no label.",
      props: {
        id: "The record's id: what the table's `selection` holds when the row is selected, and what its checkbox is named for screen readers. Unique among the rows.",
        press:
          'What pressing the row does (`responds`, `calls` or `runs`); none for a row that is not pressable.',
        actions:
          "`menuItem`s for what else can be done to the record, in a menu opened by the row's More button; none, no button.",
        cells: 'Its cells, as the trailing block, one per column in order.',
      },
    },
  },
);
