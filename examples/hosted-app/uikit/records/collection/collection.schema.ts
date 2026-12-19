/**
 * What the kit's collections share (kit: Table and List): a loading state, what they show when they
 * hold nothing (`empty`, an EmptyState), and paging — the page, 1-based, a bind the view reads to
 * give its records, how many a page holds, and how many there are. Spread into each collection's
 * schema, so a collection never declares them itself.
 */

import { z } from 'zod';
import { int } from '../../kit/ista-types.ts';
import { bind, nested } from '../../kit/props.ts';
import { PAGE_SIZE } from '../../navigation/pagination/pagination.schema.ts';

export const collection = {
  page: bind(int(), { optional: true }),
  pageSize: int().default(PAGE_SIZE),
  total: int().nullable(),
  loading: z.boolean().default(false),
  empty: nested(),
} as const;
