/**
 * Orders and dominance over a rooted directed graph known node by node: a reverse postorder, the
 * dominator tree (Cooper, Harvey and Kennedy's iterative algorithm over that order), and the loops
 * its back edges make, which is what laying out code (compiler/lowering/flow/layout.ts) and
 * printing it structured (codegen/control/structured/) read of a control-flow graph.
 *
 * - **Only what the root reaches** is ordered and dominated; a node no path reaches has no
 *   dominator and is in no loop.
 * - **A node's successors come in their order** in the reverse postorder where the walk allows:
 *   the first successor's nodes before the second's, as source reads.
 * - **Reducible** means every edge the order runs backwards along enters a node dominating its
 *   source: a back edge, whose target is a loop's header. Code printed with blocks and loops alone
 *   needs that; an irreducible graph's loops have more than one entry.
 * - The walks keep their paths on stacks of their own, so a long chain can't overflow the host's.
 */

/** A graph known node by node: where it starts, and each node's successors in their order. */
export interface RootedGraph<Node> {
  readonly root: Node;
  readonly next: (node: Node) => readonly Node[];
}

/** The nodes `graph`'s root reaches, each before every node it goes on to but along a cycle. */
export function reversePostorder<Node>(graph: RootedGraph<Node>): readonly Node[] {
  return postorder(graph).toReversed();
}

/**
 * The nodes `graph`'s root reaches, each after every node it goes on to but along a cycle, the root
 * last: the order to do work in whose every step asks for what its node goes on to. Nodes of one
 * `keyOf` are one node.
 */
export function postorder<Node>(
  { root, next }: RootedGraph<Node>,
  keyOf: (node: Node) => unknown = (node) => node,
): readonly Node[] {
  const done: Node[] = [];
  const seen = new Set([keyOf(root)]);
  const stack: { readonly node: Node; readonly pending: Node[] }[] = [
    { node: root, pending: [...next(root)] },
  ];
  for (let top = stack.at(-1); top !== undefined; top = stack.at(-1)) {
    // The last successor is walked first, so the first one ends up first once reversed.
    const successor = top.pending.pop();
    if (successor === undefined) {
      done.push(top.node);
      stack.pop();
    } else if (!seen.has(keyOf(successor))) {
      seen.add(keyOf(successor));
      stack.push({ node: successor, pending: [...next(successor)] });
    }
  }
  return done;
}

/** The dominator tree of what a graph's root reaches, and that reach in reverse postorder. */
export interface Dominators<Node> {
  /** The reached nodes in reverse postorder (`reversePostorder`). */
  readonly order: readonly Node[];
  /** A reached node's position in `order`; undefined for one no path reaches. */
  readonly positionOf: (node: Node) => number | undefined;
  /** The node's immediate dominator; undefined for the root and for a node no path reaches. */
  readonly immediate: (node: Node) => Node | undefined;
  /** The nodes `node` immediately dominates, in `order`. */
  readonly children: (node: Node) => readonly Node[];
  /** Whether every path from the root to `dominated` goes through `node` (a node dominates itself). */
  readonly dominates: (node: Node, dominated: Node) => boolean;
}

/** The dominators of `graph`. */
export function dominatorsOf<Node>(graph: RootedGraph<Node>): Dominators<Node> {
  const order = reversePostorder(graph);
  const position = new Map(order.map((node, at) => [node, at]));
  const predecessors = order.map((): number[] => []);
  order.forEach((node, at) => {
    for (const successor of graph.next(node)) {
      predecessors[position.get(successor) ?? -1]?.push(at);
    }
  });
  const immediate = immediateDominators(predecessors);
  const children = order.map((): Node[] => []);
  immediate.forEach((dominator, at) => {
    if (at > 0) {
      children[dominator]?.push(order[at] as Node);
    }
  });
  const { entered, left } = treeIntervals(
    children.map((nodes) => nodes.map((node) => position.get(node) ?? 0)),
  );
  return {
    order,
    positionOf: (node) => position.get(node),
    immediate: (node) => {
      const at = position.get(node);
      return at === undefined || at === 0 ? undefined : order[immediate[at] ?? 0];
    },
    children: (node) => children[position.get(node) ?? -1] ?? [],
    dominates: (node, dominated) => {
      const outer = position.get(node);
      const inner = position.get(dominated);
      if (outer === undefined || inner === undefined) {
        return false;
      }
      return (
        (entered[outer] ?? 0) <= (entered[inner] ?? 0) && (left[inner] ?? 0) <= (left[outer] ?? 0)
      );
    },
  };
}

/**
 * Each position's immediate dominator, by position in reverse postorder, from each position's
 * predecessors: Cooper, Harvey and Kennedy's "A Simple, Fast Dominance Algorithm" (the root's is
 * itself).
 */
function immediateDominators(predecessors: readonly (readonly number[])[]): readonly number[] {
  const immediate: (number | undefined)[] = predecessors.map(() => undefined);
  immediate[0] = 0;
  const intersect = (first: number, second: number) => {
    let [left, right] = [first, second];
    while (left !== right) {
      while (left > right) {
        left = immediate[left] ?? 0;
      }
      while (right > left) {
        right = immediate[right] ?? 0;
      }
    }
    return left;
  };
  for (let changed = true; changed; ) {
    changed = false;
    for (let at = 1; at < predecessors.length; at += 1) {
      // Never empty: the walk's parent of `at` comes before it in the order, so it is done.
      const known = (predecessors[at] ?? []).filter((each) => immediate[each] !== undefined);
      const found = known.reduce(intersect);
      if (immediate[at] !== found) {
        immediate[at] = found;
        changed = true;
      }
    }
  }
  return immediate.map((each) => each ?? 0);
}

/**
 * When a walk of the tree `children` gives (by position, the root at 0) enters and leaves each
 * node, so one node's interval holds another's exactly when it is the other's ancestor.
 */
function treeIntervals(children: readonly (readonly number[])[]): {
  readonly entered: readonly number[];
  readonly left: readonly number[];
} {
  const entered: number[] = [];
  const left: number[] = [];
  let clock = 0;
  const stack: { readonly node: number; next: number }[] = [{ node: 0, next: 0 }];
  entered[0] = clock;
  for (let top = stack.at(-1); top !== undefined; top = stack.at(-1)) {
    const child = children[top.node]?.[top.next];
    top.next += 1;
    clock += 1;
    if (child === undefined) {
      left[top.node] = clock;
      stack.pop();
    } else {
      entered[child] = clock;
      stack.push({ node: child, next: 0 });
    }
  }
  return { entered, left };
}

/** The loops of a graph's back edges, and whether those are all its cycles (the banner). */
export interface Loops<Node> {
  /** The nodes a back edge enters, each a loop's header. */
  readonly headers: ReadonlySet<Node>;
  /** Whether every edge the order runs backwards along is a back edge. */
  readonly reducible: boolean;
}

/** The loops of `graph`, over its `dominators`. */
export function loopsOf<Node>(graph: RootedGraph<Node>, dominators: Dominators<Node>): Loops<Node> {
  const headers = new Set<Node>();
  let reducible = true;
  dominators.order.forEach((node, at) => {
    for (const successor of graph.next(node)) {
      if ((dominators.positionOf(successor) ?? Number.POSITIVE_INFINITY) <= at) {
        if (dominators.dominates(successor, node)) {
          headers.add(successor);
        } else {
          reducible = false;
        }
      }
    }
  });
  return { headers, reducible };
}
