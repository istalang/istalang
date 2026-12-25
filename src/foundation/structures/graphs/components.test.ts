/**
 * Each node's component against its definition: the nodes it reaches that reach it back, itself
 * among them, checked over random graphs by brute-force reachability, whichever node is asked
 * first. A chain of runtime size is one node a component, found without the host's stack.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { sameItems } from '../equality.ts';
import { Entries } from '../memo/entries/index.ts';
import { componentsIn } from './components.ts';
import { nodesReachedFrom } from './reachable.ts';

interface Node {
  readonly id: number;
}

/** A graph of `size` nodes with `pairs` as its edges, its components, and how often each node was asked for its targets. */
function graphOf(
  size: number,
  pairs: readonly (readonly [number, number])[],
  before?: { readonly nodes: readonly Node[]; readonly entries: Entries<never> },
) {
  const nodes = before?.nodes ?? Array.from({ length: size }, (_, id) => ({ id }));
  const at = (index: number) => nodes[index % size] as Node;
  const targets = new Map<Node, Node[]>(nodes.map((node) => [node, []]));
  for (const [from, to] of pairs) {
    targets.get(at(from))?.push(at(to));
  }
  const asked = { times: 0 };
  const targetsOf = (node: Node) => {
    asked.times += 1;
    return targets.get(node) ?? [];
  };
  const entries = new Entries<never>({ previous: before?.entries });
  const edges = entries.input({ name: 'edges', read: targetsOf, equal: sameItems() });
  const componentOf = componentsIn(entries, {
    name: 'components',
    targetsOf: edges,
    before: (first, second) => first.id - second.id,
  });
  return { nodes, targets, componentOf, asked, entries };
}

const graphs = fc.record({
  size: fc.integer({ min: 1, max: 7 }),
  pairs: fc.array(fc.tuple(fc.nat(6), fc.nat(6)), { maxLength: 14 }),
  order: fc.array(fc.nat(6), { maxLength: 7 }),
});

describe('componentsIn', () => {
  it('gives each node those it reaches that reach it back, in order, whoever is asked first', () => {
    fc.assert(
      fc.property(graphs, ({ size, pairs, order }) => {
        const { nodes, targets, componentOf } = graphOf(size, pairs);
        const reached = (node: Node) => nodesReachedFrom([node], (from) => targets.get(from) ?? []);
        const asked = [...order.map((index) => nodes[index % size] as Node), ...nodes];
        for (const node of asked) {
          expect(componentOf(node)).toEqual(
            nodes.filter((each) => reached(node).has(each) && reached(each).has(node)),
          );
        }
      }),
      { numRuns: 2000 },
    );
  });

  it('gives the same in a revision made from one of other edges', () => {
    fc.assert(
      fc.property(graphs, graphs, ({ size, pairs, order }, later) => {
        const first = graphOf(size, pairs);
        for (const index of order) {
          first.componentOf(first.nodes[index % size] as Node);
        }
        const second = graphOf(size, later.pairs, first);
        const fresh = graphOf(size, later.pairs, { nodes: first.nodes, entries: new Entries() });
        const asked = [
          ...later.order.map((index) => first.nodes[index % size] as Node),
          ...first.nodes,
        ];
        for (const node of asked) {
          expect(second.componentOf(node)).toEqual(fresh.componentOf(node));
        }
      }),
      { numRuns: 2000 },
    );
  });

  it('walks a long chain once in all, asked from its start', () => {
    const size = 20_000;
    const { nodes, componentOf, asked } = graphOf(
      size,
      Array.from({ length: size - 1 }, (_, id) => [id, id + 1] as const),
    );
    expect(nodes.every((node) => componentOf(node).length === 1)).toBe(true);
    // A node is asked for its targets a few times, never once per node before it.
    expect(asked.times).toBeLessThan(size * 8);
  });
});
