/**
 * A node related to a whole row at once is related as it is to each of the row in turn: the two ways
 * of adding (relations.ts) are one rule, whatever is allowed, traced or held before.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { NodeId } from '../node-numbering.ts';
import { type Allowed, AllowedRows } from './allowed.ts';
import { NodeNumbering } from './node-numbering.ts';
import { Relations } from './relations.ts';
import { TracedRelation } from './traced-relation.ts';
import { eitherRow, rowThrough, type TracedRow } from './traced-row.ts';
import { byTypes, through, throughCell, type Via } from './via.ts';

// Node ids span negatives (globals) and a range wider than one word.
const nodes: readonly NodeId[] = [-2, -1, 0, 1, 2, 3, 40, 41];
const anyNode = fc.constantFrom(...nodes);
/** The node whose row a step gives. */
const holder: NodeId = 0;
const anyVia: fc.Arbitrary<Via> = fc.oneof(
  fc.constant(undefined),
  fc.constant(byTypes),
  anyNode.map(throughCell),
  anyNode.map((node) => ({ clones: new Set([node]), cells: new Set<NodeId>(), byTypes: false })),
);

const anyStep = fc.record({
  kind: fc.constantFrom('reach', 'alias', 'share', 'carry'),
  from: anyNode,
  live: fc.boolean(),
  to: fc.array(fc.tuple(anyNode, anyVia), { maxLength: 6 }),
});
type Step = typeof anyStep extends fc.Arbitrary<infer Found> ? Found : never;

/** Pairs kept out as types would keep them, one way for reach, both ways alike for the others. */
const anyAllowed: fc.Arbitrary<Allowed> = fc
  .record({
    reach: fc.array(fc.tuple(anyNode, anyNode)),
    alias: fc.array(fc.tuple(anyNode, anyNode)),
    share: fc.array(fc.tuple(anyNode, anyNode)),
    cells: fc.array(anyNode, { maxLength: 3 }),
  })
  .map(({ reach, alias, share, cells }) => {
    const among = (pairs: readonly (readonly [NodeId, NodeId])[], first: NodeId, second: NodeId) =>
      pairs.some(([one, other]) => one === first && other === second);
    const apart = (pairs: typeof alias) => (first: NodeId, second: NodeId) =>
      !(among(pairs, first, second) || among(pairs, second, first));
    return {
      reach: (from, to) => !among(reach, from, to),
      alias: apart(alias),
      share: apart(share),
      whole: () => true,
      cell: (node) => cells.includes(node),
    };
  });

/** `pairs` as one node's row: a pair given twice, plainly once, keeps its first trace unread. */
function givenTo(numbering: NodeNumbering, pairs: Step['to']): TracedRelation {
  const given = new TracedRelation(numbering);
  for (const [each, via] of pairs) {
    given.add(holder, each, via);
  }
  return given;
}

function takeByPairs(
  relations: Relations,
  { kind, from, live }: Step,
  given: TracedRelation,
): void {
  for (const each of given.targets(holder)) {
    const via = given.viaOf(holder, each);
    if (kind === 'reach') {
      relations.addReach(from, each, { live, via });
    } else if (kind === 'alias') {
      relations.addAlias(from, each, via);
    } else if (kind === 'share') {
      relations.addShare(from, each, via);
    } else {
      relations.wholes.add(from, each);
    }
  }
}

function takeByRow(relations: Relations, step: Step, given: TracedRelation): void {
  const { kind, from, live } = step;
  const row = given.row(holder);
  if (kind === 'reach') {
    relations.addReachRow(from, row, live);
  } else if (kind === 'alias') {
    relations.addAliasRow(from, row);
  } else if (kind === 'share') {
    relations.addShareRow(from, row);
  } else {
    takeByPairs(relations, step, given);
  }
}

/** Every pair, and what it is through. */
function pairsOf(relations: Relations) {
  const traced = (relation: TracedRelation) =>
    nodes.flatMap((from) =>
      nodes
        .filter((to) => relation.has(from, to))
        .map((to) => ({ from, to, via: relation.viaOf(from, to) })),
    );
  return {
    reach: traced(relations.reach),
    alias: traced(relations.alias),
    share: traced(relations.share),
    wholes: nodes.map((node) => new Set(relations.wholes.targets(node))),
  };
}

describe('Relations', () => {
  it('relates a node to a row as to each node of it', () => {
    fc.assert(
      fc.property(anyAllowed, fc.array(anyStep, { maxLength: 12 }), (allowed, steps) => {
        const numbering = new NodeNumbering();
        const rows = new AllowedRows(allowed, numbering);
        const [byPairs, byRows] = [new Relations(numbering, rows), new Relations(numbering, rows)];
        for (const step of steps) {
          const given = givenTo(numbering, step.to);
          takeByPairs(byPairs, step, given);
          takeByRow(byRows, step, given);
          expect(pairsOf(byRows)).toEqual(pairsOf(byPairs));
        }
      }),
    );
  });
});

/** What `row` relates the holder to, read as a relation holding it alone gives it. */
function readOf(numbering: NodeNumbering, row: TracedRow): (node: NodeId) => Via | 'none' {
  const relation = new TracedRelation(numbering);
  relation.addRow(holder, row);
  return (node) => (relation.has(holder, node) ? relation.viaOf(holder, node) : 'none');
}

describe('a row', () => {
  const pairs = fc.array(fc.tuple(anyNode, anyVia), { maxLength: 8 });

  it('is through more as each of its pairs is', () => {
    fc.assert(
      fc.property(pairs, anyVia, (given, via) => {
        const numbering = new NodeNumbering();
        const relation = givenTo(numbering, given);
        const read = readOf(numbering, rowThrough(relation.row(holder), via));
        for (const node of relation.targets(holder)) {
          expect(read(node)).toEqual(through(relation.viaOf(holder, node), via));
        }
      }),
    );
  });

  it('joins another as each of their pairs do', () => {
    fc.assert(
      fc.property(pairs, pairs, anyVia, (first, second, via) => {
        const numbering = new NodeNumbering();
        const [one, other] = [givenTo(numbering, first), givenTo(numbering, second)];
        const both = givenTo(numbering, first);
        both.join(other);
        const row = eitherRow(one.row(holder), other.row(holder));
        const read = readOf(numbering, rowThrough(row, via));
        for (const node of both.targets(holder)) {
          expect(read(node)).toEqual(through(both.viaOf(holder, node), via));
        }
      }),
    );
  });
});
