/**
 * Sets closed over edges against their definition: with items passed through as they are, a node's
 * set is the own items of every node it reaches, itself included, checked over random graphs by
 * brute-force reachability, whichever node is asked first. An edge reads its target's set through
 * it, and an edge to itself adds nothing.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { Entries } from '../memo/entries/index.ts';
import { type ClosedSetOptions, closedSets } from './closed-sets.ts';

interface Node {
  readonly id: number;
}

interface Edge {
  readonly to: Node;
  readonly tag: string;
}

/** Each node `start` reaches by edges, itself included. */
function reachedFrom(edges: ReadonlyMap<Node, readonly Edge[]>, start: Node): ReadonlySet<Node> {
  const reached = new Set([start]);
  const pending = [start];
  for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
    for (const { to } of edges.get(node) ?? []) {
      if (!reached.has(to)) {
        reached.add(to);
        pending.push(to);
      }
    }
  }
  return reached;
}

/** A graph of `size` nodes with `pairs` as its edges, and a table of sets over it. */
function graphOf(
  size: number,
  pairs: readonly (readonly [number, number])[],
  options: Partial<ClosedSetOptions<Node, Edge, string>> = {},
) {
  const nodes = Array.from({ length: size }, (_, id) => ({ id }));
  const at = (index: number) => nodes[index % size] as Node;
  const edges = new Map(
    nodes.map((node) => [
      node,
      pairs.filter(([from]) => at(from) === node).map(([, to]) => ({ to: at(to), tag: '' })),
    ]),
  );
  const closed = closedSets<string, Node, Edge, string>(new Entries<string>(), {
    name: 'sets',
    identityOf: ({ id }) => id,
    own: ({ id }) => [`n${id}`],
    edgesOf: (node) => edges.get(node) ?? [],
    targetOf: ({ to }) => to,
    through: (_node, _edge, items) => items,
    keyOf: (item) => item,
    ...options,
  });
  return { nodes, edges, closed };
}

const graphs = fc.record({
  size: fc.integer({ min: 1, max: 7 }),
  pairs: fc.array(fc.tuple(fc.nat(6), fc.nat(6)), { maxLength: 16 }),
  order: fc.array(fc.nat(6), { maxLength: 7 }),
});

describe('sets closed over edges', () => {
  it('hold the own items of every node reached, whichever node is asked first', () => {
    fc.assert(
      fc.property(graphs, ({ size, pairs, order }) => {
        const { nodes, edges, closed } = graphOf(size, pairs);
        for (const index of order) {
          closed(nodes[index % size] as Node);
        }
        for (const node of nodes) {
          const expected = [...reachedFrom(edges, node)].map(({ id }) => `n${id}`);
          expect(new Set(closed(node))).toEqual(new Set(expected));
        }
      }),
    );
  });

  it('read a target through the edge, and nothing through an edge to itself', () => {
    const { nodes, closed } = graphOf(
      3,
      [
        [0, 1],
        [1, 0],
        [1, 2],
        [2, 2],
      ],
      { through: (node, _edge, items) => items.map((item) => `${item}<${node.id}`) },
    );
    const [first, second, third] = nodes as [Node, Node, Node];
    expect(closed(third)).toEqual(['n2']);
    expect(new Set(closed(second))).toEqual(new Set(['n0<1', 'n1', 'n2<1']));
    expect(closed(first)).toContain('n2<1<0');
  });
});
