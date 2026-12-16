/**
 * Spelling graphs by their distinct parts: two graphs spell alike exactly when they unfold alike,
 * whatever objects they share, and a graph sharing a part along every level spells in size linear
 * in its levels, each distinct part spelled once.
 */

import fc from 'fast-check';
import { expect, it } from 'vitest';
import { spelledWhole } from './spelled-parts.ts';

/** A tree of labelled nodes, possibly sharing subtrees as one object. */
interface Node {
  readonly label: string;
  readonly children: readonly Node[];
}

const labels = fc.constantFrom('a', 'b', '^0', '1:');

const trees: fc.Arbitrary<Node> = fc.letrec<{ node: Node }>((tie) => ({
  node: fc.oneof(
    { depthSize: 'small', withCrossShrink: true },
    fc.record({ label: labels, children: fc.constant([]) }),
    fc.record({ label: labels, children: fc.array(tie('node'), { minLength: 1, maxLength: 3 }) }),
  ),
})).node;

/** `node` unfolded into a tree text, every path to a part spelling it whole. */
const unfolded = (node: Node): string =>
  `${JSON.stringify(node.label)}(${node.children.map(unfolded).join(',')})`;

const spelled = (node: Node): string =>
  spelledWhole<Node>(
    (each, refOf) => `${JSON.stringify(each.label)}(${each.children.map(refOf).join(',')})`,
    node,
  );

/** `node` rebuilt as new objects, a part shared where it was copied apart, so it unfolds alike. */
const copied = (node: Node): Node => ({ label: node.label, children: node.children.map(copied) });

it('spells two graphs alike exactly when they unfold alike', () => {
  fc.assert(
    fc.property(trees, trees, (one, other) => {
      expect(spelled(one) === spelled(other)).toBe(unfolded(one) === unfolded(other));
      expect(spelled(copied(one))).toBe(spelled(one));
    }),
  );
});

it('spells a part held twice at every level once', () => {
  const doubled = (depth: number): Node => {
    let node: Node = { label: 'a', children: [] };
    for (let level = 0; level < depth; level += 1) {
      node = { label: 'b', children: [node, copied(node)] };
    }
    return node;
  };
  expect(spelled(doubled(16)).length).toBeLessThan(3 * spelled(doubled(8)).length);
});

it('spells each distinct part once, however many paths reach it', () => {
  const chain = (depth: number): Node =>
    depth === 0 ? { label: 'a', children: [] } : { label: 'b', children: [chain(depth - 1)] };
  const shared = (depth: number): Node => {
    let node: Node = { label: 'a', children: [] };
    for (let level = 0; level < depth; level += 1) {
      node = { label: 'b', children: [node, node] };
    }
    return node;
  };
  for (const [node, parts] of [
    [chain(150), 151],
    [shared(30), 31],
  ] as const) {
    let spellings = 0;
    spelledWhole<Node>((each, refOf) => {
      spellings += 1;
      return `${each.label}(${each.children.map(refOf).join(',')})`;
    }, node);
    expect(spellings).toBe(parts);
  }
});
