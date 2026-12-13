/**
 * What the lifetime rule reads of types (design.md §5.1, §5.5), at one grain (type-facts/reach.ts),
 * each kept per type, so every function's analysis asks each once: which values it follows
 * (`tracked`); whether a type's values may reach a disposable (relevance, which decides what the
 * `handles` grain reports), which the checker keeps with their sendability
 * (types/traits/derived/sendability.ts); which nodes they may hold, surely or as an instantiation
 * decides, kept here; whether a value is only its parts; a captured `let`'s cell; and a struct's
 * fields' names, in the order its literals make them.
 *
 * - **At the `handles` grain** it follows every value that may reach a disposable, since a cycle it
 *   reports passes through such values only, and here exactly those.
 * - **At the `nodes` grain** it follows every value that may hold or reach a node at all: one
 *   containing an unbounded node, a handle, a closure, or a type not known yet.
 */

import type { EntryTable } from '../../../../foundation/structures/memo/entries/index.ts';
import type { CheckerContext, CheckerNote } from '../../contexts/context.ts';
import { relevanceOf } from '../../types/traits/derived/sendability.ts';
import type { Type } from '../../types/type/index.ts';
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
    keyOf: typeKey,
    pairs: new ReachPairs(),
  };
}
