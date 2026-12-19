/**
 * Moves through pages of results (kit: Pagination): the page, 1-based, a bind the view reads to give
 * its rows; how many items there are and how many a page holds. A Table or List given a page draws
 * one itself (its `page`), from the same view (pagination.tsx `Pager`).
 */

import { int } from '../../kit/ista-types.ts';
import { bind } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

/** How many items a page holds unless the view says otherwise (the kit's default). */
export const PAGE_SIZE = 25n;

export const pagination = defineComponent('Pagination', {
  page: bind(int()),
  total: int().nullable(),
  pageSize: int().default(PAGE_SIZE),
});
