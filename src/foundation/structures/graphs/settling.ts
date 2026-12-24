/**
 * Visiting a graph's nodes until nothing they compute changes: the worklist under every analysis
 * run to a fixpoint over code, forward or backward.
 *
 * - **In passes over one order,** each visiting the nodes waiting as it comes to them, so where the
 *   order has a node after all that lead to it, it waits for them all and is visited once; only a
 *   loop takes another pass. Rejected: a stack of what changed last, which runs all that follows two
 *   paths' meeting again for each of them, once more for every meeting before it: cubic in a
 *   function's branches.
 */

import { unreachable } from '../unreachable.ts';

/**
 * Visits each node of `waiting` as `order` comes to it, `visit` calling `wait` with each node to
 * visit after it, again where it was visited; until none waits. `order` holds every node that may.
 */
export function visitUntilSettled<Node>(
  order: readonly Node[],
  waiting: Iterable<Node>,
  visit: (node: Node, wait: (node: Node) => void) => void,
): void {
  const left = new Set(waiting);
  const wait = (node: Node) => {
    left.add(node);
  };
  while (left.size > 0) {
    let visited = false;
    for (const node of order) {
      if (left.delete(node)) {
        visited = true;
        visit(node, wait);
      }
    }
    if (!visited) {
      unreachable('A node waits to be visited that the order leaves out.');
    }
  }
}
