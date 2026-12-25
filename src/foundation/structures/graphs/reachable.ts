/**
 * The nodes or edges of a directed graph reachable from some of its nodes, for a graph known only
 * by asking each node for its own edges: a rule that judges a whole graph (a cycle, an expanding
 * edge) asks for the part its roots reach, never for every node of a program.
 *
 * The walk keeps its frontier on a stack of its own, so a long chain can't overflow the host's
 * stack, and visits each node once, so a cycle ends it.
 */

/**
 * The edges of `roots`, and of every node those edges lead to, each node's edges taken once.
 * `targetOf` gives the node an edge leads to, or undefined for an edge leading out of the graph,
 * whose target's own edges aren't followed.
 */
export function edgesReachedFrom<Node, Edge>(
  roots: Iterable<Node>,
  edgesOf: (node: Node) => readonly Edge[],
  targetOf: (edge: Edge) => Node | undefined,
): readonly Edge[] {
  const visited = new Set<Node>();
  const pending = [...roots];
  const edges: Edge[] = [];
  for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
    if (!visited.has(node)) {
      visited.add(node);
      const own = edgesOf(node);
      edges.push(...own);
      for (const edge of own) {
        const target = targetOf(edge);
        if (target !== undefined) {
          pending.push(target);
        }
      }
    }
  }
  return edges;
}

/** `roots`, and every node a path from them reaches going `next`. */
export function nodesReachedFrom<Node>(
  roots: Iterable<Node>,
  next: (node: Node) => readonly Node[],
): Set<Node> {
  const reached = new Set<Node>();
  const pending = [...roots];
  for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
    if (!reached.has(node)) {
      reached.add(node);
      pending.push(...next(node));
    }
  }
  return reached;
}

/**
 * Every node a path from `root` reaches going `next`, each after all it leads to but for those a
 * cycle leads back from, `root` itself left out: the order to do work in whose every step asks for
 * what its node leads to, so none finds it undone. Nodes of one `keyOf` are one node.
 */
export function reachedDeepestFirst<Node>(
  root: Node,
  next: (node: Node) => readonly Node[],
  keyOf: (node: Node) => unknown = (node) => node,
): readonly Node[] {
  const entered = new Set([keyOf(root)]);
  const done: Node[] = [];
  const path = [{ node: root, leads: next(root), at: 0 }];
  for (let top = path.at(-1); top !== undefined; top = path.at(-1)) {
    const target = top.leads[top.at];
    top.at += 1;
    if (target === undefined) {
      path.pop();
      done.push(top.node);
    } else if (!entered.has(keyOf(target))) {
      entered.add(keyOf(target));
      path.push({ node: target, leads: next(target), at: 0 });
    }
  }
  done.pop();
  return done;
}
