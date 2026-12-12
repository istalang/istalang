/**
 * What the lifetime rule reads of types (design.md §5.1, §5.5), each kept per type, so every
 * function's analysis asks each once: which values it follows (`tracked`), a set holding every
 * value that may reach a disposable, since a cycle it reports passes through such values only,
 * here exactly those; apart from whether a type's values may reach a disposable (relevance, which
 * decides what it reports), which the checker keeps with their sendability
 * (types/traits/derived/sendability.ts); which handles they may hold, surely or as an
 * instantiation decides, kept here; a captured `let`'s cell; and a struct's fields' names, in the
 * order its literals make them.
 */

import type { EntryTable } from '../../../../foundation/structures/memo/entries/index.ts';
import type { CheckerContext, CheckerNote } from '../../contexts/context.ts';
import { relevanceOf } from '../../types/traits/derived/sendability.ts';
import type { Type } from '../../types/type/index.ts';
import type { AnalysisContext } from './analysis/body.ts';
import { ReachPairs } from './analysis/cycles/reach-pairs.ts';
import { type HandleReach, handleReachOf, sameHandleReach } from './type-facts/relations.ts';

/**
 * What the analysis reads of types: whether its values may reach a disposable, and which handles
 * they may hold, kept as entries per type; and its cell, and its fields' names.
 */
export function typeFactsOf(checker: CheckerContext): AnalysisContext['facts'] {
  const handles: EntryTable<CheckerNote, string, HandleReach, Type> = checker.entries.table({
    name: 'lifetime handles',
    compute: (_key: string, type: Type) => handleReachOf(checker, type),
    equal: sameHandleReach,
  });
  const knownHandles: EntryTable<CheckerNote, string, HandleReach, Type> = checker.entries.table({
    name: 'lifetime known handles',
    compute: (_key: string, type: Type) => handleReachOf(checker, type, 'nothing'),
    equal: sameHandleReach,
  });
  const typeKey = (type: Type) => checker.typeKeys.typeKey(type);
  return {
    tracked: (type) => relevanceOf(checker, type) !== 'no',
    relevanceOf: (type) => relevanceOf(checker, type),
    reachOf: (type) => handles.get(typeKey(type), type),
    knownReachOf: (type) => knownHandles.get(typeKey(type), type),
    cellOf: (type) => checker.cellOf(type),
    keyOf: typeKey,
    pairs: new ReachPairs(),
  };
}
