/**
 * Table, its column and sort types and their help.
 *
 * - A column sorts by a key of the app's (`sortBy`, an app value `K`, such as an enum's variant) and
 *   the sort names that key, never a column's place, so the process sorting rows reads a meaning,
 *   not the view's column order.
 * - Sorting, selecting and paging are binds the view reads to give its rows; the table only draws
 *   them. Paging, loading and `empty` are every collection's (collection.schema.ts).
 */

import { z } from 'zod';
import { enumOf, structOf } from '../../kit/ista-types.ts';
import { editable, nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { REGULAR_FROM, WIDE_FROM } from '../../kit/styling/size-class.ts';
import { align } from '../../values/align/align.schema.ts';
import { appValue } from '../../values/picked/app-value.ts';
import { collection, collectionDoc } from '../collection/collection.schema.ts';

export const columnWidth = enumOf('ColumnWidth', ['Auto', 'Narrow', 'Wide'], {
  about:
    'How wide a column is relative to the rest of the table, never in pixels. It applies to the head, so a compact card, which has none, ignores it.',
  members: {
    Auto: 'Sized by its content.',
    Narrow: 'Squeezed to the least its cells need: for ids, dates, amounts, buttons.',
    Wide: "About two fifths of the table's width: for the column holding the title or long text.",
  },
});

export const columnPriority = enumOf('ColumnPriority', ['Primary', 'High', 'Low'], {
  about: 'How important a column is, which decides what a narrow table keeps.',
  members: {
    Primary:
      "The row's title, one column per table: a compact card leads with its cell in bold and no label, and a pressable row is pressed through it. Never hides.",
    High: "Shows at every width; in a compact card as a pair, the column's header its label.",
    Low: `Hides below ${WIDE_FROM} px wide, in regular and compact boxes alike: the first to go.`,
  },
});

export const tableColumn = structOf(
  'TableColumn',
  {
    header: z.string(),
    align: align.default({ _type: 'Start' }),
    width: columnWidth.default({ _type: 'Auto' }),
    priority: columnPriority.default({ _type: 'High' }),
    sortBy: appValue('K').nullable(),
  },
  {
    about:
      'One column of a table: its header, how its cells line up, how wide and how important it is, and what pressing its head sorts by.',
    members: {
      header:
        "The head's text, in capitals and never wrapping, so keep it short; in a compact card, the label of this column's value. Empty for a column of buttons.",
      align:
        'How its cells line up: `Align.End` for numbers and money, which also sets their digits to line up; `Center`; `Stretch` justifies; `Baseline` is as `Start`.',
      width: 'How wide it is, relative to the table and never in pixels.',
      priority: 'How important it is (`ColumnPriority`); `Low` ones hide first.',
      sortBy:
        "What pressing its head sorts by: a value of the app's own, such as a variant of an enum, which the table's `sort` names, so moving columns about breaks nothing. None for a column that doesn't sort, or when the table has no `sort`.",
    },
  },
);

export const tableSort = structOf(
  'TableSort',
  {
    by: appValue('K'),
    descending: z.boolean().default(false),
  },
  {
    about: "A table's sort: which column's key it sorts by, and which way.",
    members: {
      by: 'The `sortBy` of the sorted column. One no column has marks none.',
      descending:
        "Whether it runs descending. Pressing the sorted column's head flips it; pressing another column's head sorts by that one ascending.",
    },
  },
);

export const table = defineComponent(
  'Table',
  {
    columns: z.array(tableColumn),
    selection: editable(z.array(z.string()), { optional: true }),
    selectionActions: nested(),
    sort: editable(tableSort, { optional: true }),
    ...collection,
    rows: nested({ trailing: true }),
  },
  {
    doc: {
      shows:
        'Rows of records with the same fields: a bordered table, its head in small mono capitals, each row a `tableRow` whose cells sit under the columns in order. Cells hold small read-only things: a `text`, a `badge`, an `avatar` with its name, a `link`, a `button`.',
      behaves: `It reads the box it sits in. From ${WIDE_FROM} px wide every column shows; below that a \`ColumnPriority.Low\` column hides; under ${REGULAR_FROM} px the head goes and each row becomes a card: its \`Primary\` cell the title, each other shown column a pair, the header at the start and the value at the end. It never scrolls sideways. A column with a \`sortBy\` has a pressable head when \`sort\` is bound: pressing it sorts by that column ascending, pressing the sorted one flips it, and an arrow shows which way; the table doesn't reorder anything, the view gives the rows sorted. A compact box has no head, so a "Sort by" menu of the sortable columns sits above the cards. With a \`selection\`, each row has a checkbox, and the head one that selects every row shown, or clears them once all are; while any is selected, a bar above the table says how many, shows \`selectionActions\` and has a button to clear. Rows with actions have a More button at their end. While \`loading\` with no rows, the head stays with three rows of pulsing cells; with none and not loading, only \`empty\` shows, the head gone.`,
      use: "Several records with the same fields, to compare or to scan: requests, people, line items. Mark the one column that names the row `Primary` and the least important `Low`, and right-align numbers with `Align.End`. No inputs in cells: to edit a row, open it in a `dialog` or a page. For records with a title and a line or two, use `list`; for one record's facts, `descriptionList`.",
      notes:
        "The view gives the rows already sorted, filtered and of the page shown, usually from a `query`; the table keeps no data of its own. A selection holds the `id`s of the selected rows; the head's select-all touches only the rows shown, leaving the ids picked on other pages as they were.",
      props: {
        columns: "Its columns, in the order its rows' cells come (`TableColumn`).",
        selection:
          "The `id`s of the selected rows: bind a `State<Array<String>>`. Given, each row has a checkbox; left out, rows can't be selected.",
        selectionActions:
          'What shows in the bar above the table while rows are selected, such as `button`s acting on them.',
        sort: "Which column the rows are sorted by and which way (`TableSort`): bind a state the view reads to sort its rows. Left out, heads don't sort.",
        ...collectionDoc,
        rows: 'Its records, as the trailing block of `tableRow`s.',
      },
    },
  },
);
