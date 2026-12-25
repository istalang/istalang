/**
 * Orders, dominance and loops against their definitions, by brute force over random graphs,
 * irreducible ones included: a node dominates another exactly when the root reaches the other only
 * through it, a header is what a back edge enters, and a graph is reducible exactly when taking
 * its back edges out leaves no cycle. A chain of runtime size is walked without the host's stack.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  dominatorsOf,
  loopsOf,
  postorder,
  type RootedGraph,
  reversePostorder,
} from './dominators.ts';
import { nodesReachedFrom } from './reachable.ts';

/** A graph of the nodes 0 to 7, rooted at 0, given as each node's successors. */
const graphs = fc
  .array(fc.array(fc.nat(7), { maxLength: 3 }), { minLength: 8, maxLength: 8 })
  .map((successors): RootedGraph<number> => ({ root: 0, next: (node) => successors[node] ?? [] }));

/** What `graph`'s root reaches, never through `avoided`. */
function reachedAvoiding(graph: RootedGraph<number>, avoided?: number): ReadonlySet<number> {
  return nodesReachedFrom(graph.root === avoided ? [] : [graph.root], (node) =>
    graph.next(node).filter((each) => each !== avoided),
  );
}

/** Whether `node` dominates `dominated`, by its definition. */
function dominatesByPaths(graph: RootedGraph<number>, node: number, dominated: number): boolean {
  return (
    reachedAvoiding(graph).has(dominated) &&
    (node === dominated || !reachedAvoiding(graph, node).has(dominated))
  );
}

/** Whether `nodes` hold a cycle along the edges `next` keeps. */
function hasCycle(nodes: ReadonlySet<number>, next: (node: number) => readonly number[]): boolean {
  return [...nodes].some((start) =>
    nodesReachedFrom(next(start), (node) => next(node).filter((each) => nodes.has(each))).has(
      start,
    ),
  );
}

describe('postorder', () => {
  it('puts each node after what it goes on to, but for what leads back to it, the root last', () => {
    fc.assert(
      fc.property(graphs, (graph) => {
        const order = postorder(graph);
        expect(new Set(order)).toEqual(reachedAvoiding(graph));
        expect(order.at(-1)).toBe(graph.root);
        order.forEach((node, at) => {
          const later = order.slice(at + 1);
          const leadsBack = (target: number) => nodesReachedFrom([target], graph.next).has(node);
          expect(
            graph.next(node).filter((target) => later.includes(target) && !leadsBack(target)),
          ).toEqual([]);
        });
      }),
    );
  });

  it('takes nodes of one key for one node', () => {
    const graph: RootedGraph<{ id: number }> = {
      root: { id: 0 },
      next: ({ id }) => (id < 3 ? [{ id: id + 1 }, { id: 3 }] : []),
    };
    expect(postorder(graph, ({ id }) => id).map(({ id }) => id)).toEqual([3, 2, 1, 0]);
  });
});

describe('reversePostorder', () => {
  it('orders what the root reaches, each node after one of its predecessors but the root', () => {
    fc.assert(
      fc.property(graphs, (graph) => {
        const order = reversePostorder(graph);
        expect(new Set(order)).toEqual(reachedAvoiding(graph));
        expect(order).toHaveLength(new Set(order).size);
        order.slice(1).forEach((node, at) => {
          expect(order.slice(0, at + 1).some((each) => graph.next(each).includes(node))).toBe(true);
        });
      }),
    );
  });

  it('puts a node’s first successor first where nothing else reaches them', () => {
    const graph: RootedGraph<number> = { root: 0, next: (node) => ({ 0: [1, 2] })[node] ?? [] };
    expect(reversePostorder(graph)).toEqual([0, 1, 2]);
  });

  it('walks a chain of runtime size without the host’s stack', () => {
    const length = 200_000;
    const order = reversePostorder({
      root: 0,
      next: (node) => (node < length ? [node + 1] : []),
    });
    expect(order).toHaveLength(length + 1);
  });
});

describe('dominatorsOf', () => {
  it('dominates exactly where every path from the root goes through the node', () => {
    fc.assert(
      fc.property(graphs, (graph) => {
        const dominators = dominatorsOf(graph);
        for (let node = 0; node < 8; node += 1) {
          for (let dominated = 0; dominated < 8; dominated += 1) {
            expect(dominators.dominates(node, dominated)).toBe(
              dominatesByPaths(graph, node, dominated),
            );
          }
        }
      }),
    );
  });

  it('gives each reached node but the root its nearest strict dominator, as a child of it', () => {
    fc.assert(
      fc.property(graphs, (graph) => {
        const dominators = dominatorsOf(graph);
        for (const node of dominators.order.slice(1)) {
          const immediate = dominators.immediate(node);
          expect(immediate).toBeDefined();
          const strict = dominators.order.filter(
            (each) => each !== node && dominatesByPaths(graph, each, node),
          );
          expect(strict).toContain(immediate);
          for (const each of strict) {
            expect(dominatesByPaths(graph, each, immediate ?? -1)).toBe(true);
          }
          expect(dominators.children(immediate ?? -1)).toContain(node);
        }
        expect(dominators.immediate(0)).toBeUndefined();
      }),
    );
  });
});

describe('loopsOf', () => {
  it('heads a loop where a back edge enters, and is reducible when no cycle is left without them', () => {
    fc.assert(
      fc.property(graphs, (graph) => {
        const reached = reachedAvoiding(graph);
        const isBackEdge = (from: number, to: number) => dominatesByPaths(graph, to, from);
        const headers = [...reached].flatMap((node) =>
          graph.next(node).filter((to) => isBackEdge(node, to)),
        );
        const loops = loopsOf(graph, dominatorsOf(graph));
        expect(loops.headers).toEqual(new Set(headers));
        expect(loops.reducible).toBe(
          !hasCycle(reached, (node) => graph.next(node).filter((to) => !isBackEdge(node, to))),
        );
      }),
    );
  });

  it('finds the classic irreducible pair of entries irreducible', () => {
    const graph: RootedGraph<number> = {
      root: 0,
      next: (node) => ({ 0: [1, 2], 1: [2], 2: [1] })[node] ?? [],
    };
    expect(loopsOf(graph, dominatorsOf(graph)).reducible).toBe(false);
  });
});
