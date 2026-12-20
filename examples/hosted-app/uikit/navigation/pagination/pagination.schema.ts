/**
 * Pagination's props and help. A Table or List given a page draws one itself (its `page`), from the
 * same view (pagination.tsx `Pager`).
 */

import { int } from '../../kit/ista-types.ts';
import { editable } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { REGULAR_FROM } from '../../kit/styling/size-class.ts';

/** How many items a page holds unless the view says otherwise (the kit's default). */
const PAGE_SIZE = 25n;

/**
 * Paging's props, declared once: Pagination's, and every collection's (records/collection), where
 * the page is `optional`, since a collection pages only when given one.
 */
export const paging = <const O extends boolean = false>({
  optional = false as O,
}: {
  readonly optional?: O;
} = {}) =>
  ({
    page: editable(int(), { optional }),
    total: int().nullable(),
    pageSize: int().default(PAGE_SIZE),
  }) as const;

export const pagination = defineComponent('Pagination', paging(), {
  doc: {
    shows:
      'Moves through pages of results: the range shown ("26–50 of 196"), arrows for the previous and next page and buttons for the pages between, the current one filled.',
    behaves: `From a regular box width (${REGULAR_FROM} px) it shows the range at the start, and at the end the first and last pages, a window of three around the current one and \`…\` where pages are left out (‹ 1 … 4 5 6 … 8 ›; at an end the three are there: ‹ 1 2 3 … 8 ›). In a compact box it shows Previous, "2 of 8" and Next in a row at the start. Previous is off on the first page and Next on the last. Pressing a page sets \`page\`. A \`page\` past the end shows as the last. With no \`total\` it shows only "Page 2", with no page buttons and Next always open; a \`total\` of 0 reads "0 of 0".`,
    use: 'Results you lay out yourself, such as a `grid` of cards: read `page` and `pageSize` to pick the rows to show. A `table` or `list` given a `page` draws its own pager, so add none beside it.',
    props: {
      page: 'The current page, counting from 1: a state of your own (`state(1)`), set when a person picks a page; read it to choose the rows.',
      total: 'How many items there are in all, so the pages can be counted; none when unknown.',
      pageSize: 'How many items one page holds (at least 1).',
    },
  },
});
