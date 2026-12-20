/**
 * Moves through pages of results (kit: Pagination): the page, 1-based, a bind the view reads to give
 * its rows; how many items there are and how many a page holds. A Table or List given a page draws
 * one itself (its `page`), from the same view (pagination.tsx `Pager`).
 */

import { int } from '../../kit/ista-types.ts';
import { bind } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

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
    page: bind(int(), { optional }),
    total: int().nullable(),
    pageSize: int().default(PAGE_SIZE),
  }) as const;

export const pagination = defineComponent('Pagination', paging());
