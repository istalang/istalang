/**
 * Rows of records with the same fields (kit: Table): its rows are its children (`tableRow`), each
 * holding its cells and its record's id, so a selection binds the ids selected. Columns say how important
 * they are, which decides what a narrow table hides. Sorting, selecting and paging are binds the
 * view reads to give its rows; the table only draws them. A sort names its column by index.
 */

import { z } from 'zod';
import { enumOf, int, structOf } from '../../kit/ista-types.ts';
import { bind, nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { align } from '../../values/align/align.schema.ts';

export const columnWidth = enumOf('ColumnWidth', ['Auto', 'Narrow', 'Wide']);

export const priority = enumOf('Priority', ['Primary', 'High', 'Low']);

export const column = structOf('Column', {
  header: z.string(),
  align: align.default({ _type: 'Start' }),
  width: columnWidth.default({ _type: 'Auto' }),
  priority: priority.default({ _type: 'High' }),
  sortable: z.boolean().default(false),
});

/** How many rows a page holds unless the view says otherwise (the kit's default). */
const PAGE_SIZE = 25n;

export const sort = structOf('Sort', { column: int(), descending: z.boolean().default(false) });

export const table = defineComponent('Table', {
  columns: z.array(column),
  selection: bind(z.array(z.string()), { optional: true }),
  selectionActions: nested(),
  sort: bind(sort, { optional: true }),
  page: bind(int(), { optional: true }),
  pageSize: int().default(PAGE_SIZE),
  total: int().nullable(),
  loading: z.boolean().default(false),
  empty: nested(),
  rows: nested({ trailing: true }),
});
