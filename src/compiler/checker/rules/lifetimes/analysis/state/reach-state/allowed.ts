/** What the reach state (index.ts) may relate, as the nodes' types allow. */

import type { NodeId } from '../node-numbering.ts';

/**
 * Which pairs the nodes' types allow at all (the declaration graph's answer): a relation they
 * forbid can't hold, so it is never added, whatever it would be inherited from. And which nodes
 * what is read out of them is followed back to (`whole`): only those `carriedBy` is asked of.
 */
export interface Allowed {
  readonly reach: (from: NodeId, to: NodeId) => boolean;
  readonly alias: (first: NodeId, second: NodeId) => boolean;
  readonly share: (first: NodeId, second: NodeId) => boolean;
  readonly whole: (node: NodeId) => boolean;
}

export const anything: Allowed = {
  reach: () => true,
  alias: () => true,
  share: () => true,
  whole: () => true,
};
