/**
 * What the kit's collections share (kit: Table and List): a loading state, what they show when they
 * hold nothing (`empty`, an EmptyState), and paging — the page, 1-based, a bind the view reads to
 * give its records, how many a page holds, and how many there are. Spread into each collection's
 * schema, so a collection never declares them itself.
 */

import { z } from 'zod';
import { nested } from '../../kit/props.ts';
import { paging } from '../../navigation/pagination/pagination.schema.ts';

export const collection = {
  ...paging({ optional: true }),
  loading: z.boolean().default(false),
  empty: nested(),
} as const;
