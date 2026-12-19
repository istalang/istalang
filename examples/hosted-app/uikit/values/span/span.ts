/**
 * How a Grid or a Form places a child by its `span` (span.schema.ts): a child whose node takes the
 * whole row spans every column; anything else, or a node with no span, takes one cell.
 */

import type { Child } from '../../kit/ui.ts';

/** Whether `child`'s node takes the whole row. */
export const spansRow = ({ node }: Child) =>
  (node as { readonly span?: { readonly _type: string } }).span?._type === 'Full';
