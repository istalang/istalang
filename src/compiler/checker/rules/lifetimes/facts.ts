/**
 * What the lifetime rule reads of types (design.md §5.1, §5.5), at one grain (type-facts/reach.ts),
 * each kept per type, so every function's analysis asks each once: which values it follows
 * (`tracked`); whether a type's values may reach a disposable (relevance, which decides what the
 * `handles` grain reports), which the checker keeps with their sendability
 * (types/traits/derived/sendability.ts); which nodes they may hold, surely or as an instantiation
 * decides, kept here; whether a value is only its parts; a captured `let`'s cell; a struct's
 * fields' names, in the order its literals make them; and whether two narrowed reads of one value
 * are never one value (`readsApart`).
 *
 * - **At the `handles` grain** it follows every value that may reach a disposable, since a cycle it
 *   reports passes through such values only, and here exactly those.
 * - **At the `nodes` grain** it follows every value that may hold or reach a node at all: one
 *   containing an unbounded node, a handle, a closure, or a type not known yet.
 */

import type { EntryTable } from '../../../../foundation/structures/memo/entries/index.ts';
import type { CheckerContext, CheckerNote } from '../../contexts/context.ts';
import type { MemberStep } from '../../surface/patterns/checked-steps.ts';
import { areDisjoint } from '../../types/algebra/questions.ts';
import { sameNormalForm } from '../../types/identity/identity.ts';
import { relevanceOf } from '../../types/traits/derived/sendability.ts';
import { mustHold } from '../../types/type/answers.ts';
import { membersOf, type Type } from '../../types/type/index.ts';
import type { TypeRules } from '../../types/type/type-rules.ts';
import type { AnalysisContext } from './analysis/context.ts';
import { ReachPairs } from './analysis/cycles/reach-pairs.ts';
import { isUnboundedSize } from './type-facts/externs.ts';
import {
  type Grain,
  type HandleReach,
  isOnlyItsParts,
  nodesAreValues,
  reachesAnything,
  reachOf,
  sameHandleReach,
} from './type-facts/reach.ts';
import { typeRelations } from './type-facts/relations.ts';

/**
 * What the analysis reads of types at `grain`: whether its values may reach a disposable, and which
 * nodes they may hold, kept as entries per type; and its cell, and its fields' names.
 */
export function typeFactsOf(checker: CheckerContext, grain: Grain): AnalysisContext['facts'] {
  const isUnbounded = (type: Parameters<typeof isUnboundedSize>[1]) =>
    isUnboundedSize(checker, type);
  const handles: EntryTable<CheckerNote, string, HandleReach, Type> = checker.entries.table({
    name: `lifetime ${grain}`,
    compute: (_key: string, type: Type) => reachOf(checker, type, { grain, isUnbounded }),
    equal: sameHandleReach,
  });
  const knownHandles: EntryTable<CheckerNote, string, HandleReach, Type> = checker.entries.table({
    name: `lifetime known ${grain}`,
    compute: (_key: string, type: Type) =>
      reachOf(checker, type, { grain, isUnbounded, unknown: 'nothing' }),
    equal: sameHandleReach,
  });
  const typeKey = (type: Type) => checker.typeKeys.typeKey(type);
  const reachOfType = (type: Type) => handles.get(typeKey(type), type);
  const { holdsUnbounded } = typeRelations(checker, { isUnbounded });
  return {
    grain,
    tracked: nodesAreValues(grain)
      ? (type) => reachesAnything(reachOfType(type))
      : (type) => relevanceOf(checker, type) !== 'no',
    relevanceOf: (type) => relevanceOf(checker, type),
    reachOf: reachOfType,
    knownReachOf: (type) => knownHandles.get(typeKey(type), type),
    isOnlyItsParts: (type) => isOnlyItsParts(type, { grain, isUnbounded }),
    holdsUnbounded,
    cellOf: (type) => checker.cellOf(type),
    readsApart: (first, second) => readsApart(first, second, checker.typeRules),
    keyOf: typeKey,
    pairs: new ReachPairs(),
  };
}

/**
 * Whether two narrowed reads of one value are never one value: of one union, read as members of it
 * neither takes in common, since narrowing tells a union's members apart as the variants a value is
 * one of at a time (§4.2, §11.3), so `T` and `Cell<T>` of a `T | Cell<T>` are apart where the
 * algebra can't say an instantiation's `T` shares no value with `Cell<T>`; else where their types
 * share no value.
 */
function readsApart(first: MemberStep, second: MemberStep, rules: TypeRules): boolean {
  if (sameNormalForm(first.union, second.union)) {
    const members = membersOf(first.union);
    const [one, other] = [first, second].map(({ member }) => takenMembers(members, member));
    if (one !== undefined && other !== undefined) {
      return !one.some((each) => other.includes(each));
    }
  }
  return mustHold(areDisjoint(first.member, second.member, rules), 'fails');
}

/**
 * The members of a union, `members`, that a read narrowed to `read` takes: each of its members one
 * of them, or a difference of one; undefined where one is neither (a literal of a member).
 */
function takenMembers(members: readonly Type[], read: Type): readonly Type[] | undefined {
  const taken = membersOf(read).map((each) =>
    members.find((member) => sameNormalForm(member, each.kind === 'difference' ? each.of : each)),
  );
  return taken.every((each) => each !== undefined) ? taken : undefined;
}
