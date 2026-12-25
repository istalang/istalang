/**
 * What the reach state comes to hold doesn't depend on the order its nodes were numbered in: an
 * update relating a node to several takes what each of them was read out of before it hands any on,
 * so none of them misses what a later one brought.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { NodeId } from '../node-numbering.ts';
import { ReachState } from './index.ts';
import { cellsOn, clonesOn, isByTypes } from './via.ts';

const nodes: readonly NodeId[] = [0, 1, 2, 3, 4, 5];
const anyNode = fc.constantFrom(...nodes);

const updates = {
  hold: (reach, into, from) => reach.hold(into, from),
  contain: (reach, into, from) => reach.contain(into, from),
  copy: (reach, into, from) => reach.copy(into, from),
  share: (reach, into, from) => reach.share(into, from),
  whole: (reach, into, from) => reach.addWhole(into, from),
  readPart: (reach, into, from) => reach.readPart(into, from),
  readThrough: (reach, into, from) => reach.readThrough(into, from),
  readMovedOut: (reach, into, from) => reach.readMovedOut(into, from),
} satisfies Record<string, (reach: ReachState, into: NodeId, from: NodeId) => void>;

const anyUpdate = fc.record({
  kind: fc.constantFrom(...(Object.keys(updates) as (keyof typeof updates)[])),
  into: anyNode,
  from: anyNode,
});
type Update = typeof anyUpdate extends fc.Arbitrary<infer Found> ? Found : never;

/** The state `steps` make of nodes numbered in the order `numbered` lists them. */
function stateAfter(numbered: readonly NodeId[], steps: readonly Update[]): ReachState {
  const reach = ReachState.relatingNothing();
  // A node is numbered where a relation first meets it, and keeps its number once it ends.
  for (const [index, node] of numbered.entries()) {
    reach.fresh(node);
    reach.addShare(node, numbered[index - 1] ?? node);
  }
  for (const node of nodes) {
    reach.fresh(node);
  }
  for (const { kind, into, from } of steps) {
    if (into !== from) {
      updates[kind](reach, into, from);
    }
  }
  return reach;
}

/** Everything `reach` says of each pair of nodes. */
function factsOf(reach: ReachState) {
  return nodes.flatMap((first) =>
    nodes.map((second) => {
      const held = reach.heldBy(first, second);
      return {
        pair: [first, second],
        reaches: reach.reaches(first, second),
        aliases: reach.aliases(first, second),
        shares: reach.shares(first, second),
        readOutOf: reach.isReadOutOf(first, second),
        carriedBy: reach.carriedBy(first, second),
        movedOutOf: reach.movedOutOf(first).includes(second),
        held:
          held === 'plain' || held === false
            ? held
            : [[...clonesOn(held)].sort(), [...cellsOn(held)].sort(), isByTypes(held)],
      };
    }),
  );
}

describe('the reach state', () => {
  it('holds the same whatever order its nodes were numbered in', () => {
    fc.assert(
      fc.property(
        fc.shuffledSubarray([...nodes], { minLength: nodes.length }),
        fc.array(anyUpdate, { maxLength: 12 }),
        (numbered, steps) => {
          expect(factsOf(stateAfter(numbered, steps))).toEqual(factsOf(stateAfter(nodes, steps)));
        },
      ),
      {
        numRuns: 20_000,
        examples: [
          [
            [2, 1, 3, 4, 5, 0],
            [
              { kind: 'hold', into: 0, from: 1 },
              { kind: 'hold', into: 0, from: 2 },
              { kind: 'whole', into: 2, from: 3 },
              { kind: 'readThrough', into: 4, from: 0 },
            ],
          ],
          [
            [4, 3, 1, 2, 5, 0],
            [
              { kind: 'hold', into: 4, from: 1 },
              { kind: 'readPart', into: 1, from: 2 },
              { kind: 'hold', into: 1, from: 4 },
              { kind: 'readMovedOut', into: 0, from: 1 },
            ],
          ],
        ],
      },
    );
  });
});
