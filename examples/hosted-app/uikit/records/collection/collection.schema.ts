/**
 * What the kit's collections share (kit: Table and List), spread into each collection's schema so
 * none declares them itself, and the help lines for them, worded for any collection's records, so
 * each spreads those into its own `doc.props`.
 */

import { z } from 'zod';
import { nested } from '../../kit/props.ts';
import { REGULAR_FROM } from '../../kit/styling/size-class.ts';
import { paging } from '../../navigation/pagination/pagination.schema.ts';

export const collection = {
  ...paging({ optional: true }),
  loading: z.boolean().default(false),
  empty: nested(),
} as const;

export const collectionDoc = {
  page: `Which page of records is shown, counting from 1: bind a \`State<Int>\` the view reads to give the records of that page. Given, a pager draws under the records (from ${REGULAR_FROM} px wide the range, such as "26–50 of 196", and page numbers; under it Previous, "2 of 8" and Next); left out, no pager. A page past the last shows as the last.`,
  total:
    "How many records there are across all pages, for the pager's range and page count. None when unknown: the pager then shows the page number alone and Next stays open.",
  pageSize:
    "How many records a page holds, for the pager's range and page count. The view still gives only that page's records; the collection never cuts them.",
  loading:
    'Shows the loading state: with no records yet, pulsing placeholders in their place; with records, they pulse where they are. `empty` is not shown meanwhile.',
  empty:
    'What shows when there are no records and it is not loading, in a bordered box: an `emptyState` saying what is missing and how it fills. Nothing shows if left out.',
} as const satisfies Record<keyof typeof collection, string>;
