/**
 * Rows of records with the same fields (kit: Table): its rows are its children (`tableRow`), each
 * holding its cells and its record's id, so a selection binds the ids selected. Columns say how important
 * they are, which decides what a narrow table hides. Sorting, selecting and paging are binds the
 * view reads to give its rows; the table only draws them. A column sorts by a key of the app's
 * (`sortBy`, sort-key.ts) and the sort names that key, never a column's place. Paging,
 * loading and `empty` are every collection's (collection.schema.ts).
 */

import { z } from 'zod';
import { enumOf, structOf } from '../../kit/ista-types.ts';
import { bind, nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { align } from '../../values/align/align.schema.ts';
import { collection } from '../collection/collection.schema.ts';
import { sortKey } from './sort-key.ts';

export const columnWidth = enumOf('ColumnWidth', ['Auto', 'Narrow', 'Wide']);

export const columnPriority = enumOf('ColumnPriority', ['Primary', 'High', 'Low']);

export const tableColumn = structOf('TableColumn', {
  header: z.string(),
  align: align.default({ _type: 'Start' }),
  width: columnWidth.default({ _type: 'Auto' }),
  priority: columnPriority.default({ _type: 'High' }),
  /** What pressing its head sorts by; none for a column that doesn't sort. */
  sortBy: sortKey().nullable(),
});

export const tableSort = structOf('TableSort', {
  by: sortKey(),
  descending: z.boolean().default(false),
});

export const table = defineComponent('Table', {
  columns: z.array(tableColumn),
  selection: bind(z.array(z.string()), { optional: true }),
  selectionActions: nested(),
  sort: bind(tableSort, { optional: true }),
  ...collection,
  rows: nested({ trailing: true }),
});
