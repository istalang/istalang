/**
 * Partition refinement over a term graph (recursive-terms.ts). Splitting classes in their prior
 * order makes their ranks canonical: the spelling that first distinguished two classes decides
 * their order at every later depth.
 *
 * - Only terms that aren't unions are refined. A union is the set of its members' classes, so a
 *   part leading to a union and a part leading to its one member's class read alike: a union whose
 *   members turn out one class is that class, however the graph was written.
 * - A term's signature is its own structure spelled with each part's set of classes, as its key
 *   spells it (type-keys/index.ts): an `any` type's constraints, a set, in one order however
 *   written.
 */

import { compareOrdered } from '../../../../foundation/language/values/order.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { Type } from '../type/index.ts';

/** A terminal leaf already keyed, or the index of a term whose class refinement determines. */
export type Slot =
  | { readonly kind: 'leaf'; readonly type: Type; readonly key: string }
  | { readonly kind: 'term'; readonly term: number };

/** A leaf keeps its key; each term is its own class until refinement supplies a rank. */
export function slotClass(slot: Slot, classes: 'distinct' | readonly number[]): string | number {
  if (slot.kind === 'leaf') {
    return slot.key;
  }
  return classes === 'distinct'
    ? slot.term
    : (classes[slot.term] ?? unreachable('A term has no class.'));
}

/** Leaves precede terms. Leaf keys sort lexically and term classes numerically. */
export function compareClasses(a: string | number, b: string | number): number {
  if (typeof a === 'string') {
    return typeof b === 'string' ? compareOrdered(a, b) : -1;
  }
  return typeof b === 'number' ? a - b : 1;
}

/** A term graph as refinement reads it (the banner). */
interface Refinable {
  /** How many terms there are: ranks are indexed by term. */
  readonly size: number;
  /** The terms that aren't unions. */
  readonly nodes: readonly number[];
  /** The union terms. */
  readonly unions: readonly number[];
  /** A node's own structure spelled, each of its parts spelled by `spellPart`. */
  readonly spelled: (node: number, spellPart: (part: Slot) => string) => string;
  /** The members `part` stands for: a union's terminals, else `part` itself. */
  readonly membersOf: (part: Slot) => readonly Slot[];
}

/** Splits each previous class by its members' signatures, preserving the earlier class order. */
function partition(
  terms: readonly number[],
  previous: readonly number[],
  signatureOf: (term: number) => string,
) {
  const signed = terms.map((term) => ({ term, group: previous[term], key: signatureOf(term) }));
  signed.sort((a, b) => (a.group ?? -1) - (b.group ?? -1) || compareOrdered(a.key, b.key));
  const ranks = [...previous];
  let count = 0;
  for (const [index, item] of signed.entries()) {
    const prior = signed[index - 1];
    if (prior === undefined || prior.group !== item.group || prior.key !== item.key) {
      count += 1;
    }
    ranks[item.term] = count - 1;
  }
  return { ranks, count };
}

/** Each term's rank at the fixed point, then each union's rank by its set of terminal classes. */
export function refinedRanks(graph: Refinable): number[] {
  const initial = new Array<number>(graph.size).fill(-1);
  let classes = partition(graph.nodes, initial, (node) => graph.spelled(node, () => '_'));
  for (;;) {
    const spell = classesSpelled(graph, classes.ranks);
    const refined = partition(graph.nodes, classes.ranks, (node) => graph.spelled(node, spell));
    if (classes.count === refined.count) {
      break;
    }
    classes = refined;
  }
  const spell = classesSpelled(graph, classes.ranks);
  const unions = partition(graph.unions, initial, (term) => spell({ kind: 'term', term }));
  for (const union of graph.unions) {
    classes.ranks[union] = classes.count + (unions.ranks[union] ?? 0);
  }
  return classes.ranks;
}

/** A union and its singleton's terminal have the same spelling throughout refinement. */
function classesSpelled(graph: Refinable, ranks: readonly number[]): (part: Slot) => string {
  return (part) => {
    const classes = new Set(graph.membersOf(part).map((slot) => slotClass(slot, ranks)));
    return JSON.stringify(
      [...classes]
        .sort(compareClasses)
        .map((key) => (typeof key === 'string' ? [0, key] : [1, key])),
    );
  };
}
