/**
 * Natives and fields constructors have no flow to analyze. Their declared parameter passing,
 * held types and result shapes determine the summary every caller reads.
 */

import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { sameNormalFormSpelled } from '../../../types/parts/spellings.ts';
import { isHandleType } from '../../../types/properties/handles.ts';
import { awaitedOf } from '../../../types/type/functions/futures.ts';
import type { Type } from '../../../types/type/index.ts';
import { typeChildren } from '../../../types/type/type-children.ts';
import type { Input } from '../input.ts';
import { emptySummary, type Summary, summaryOf } from './summary.ts';
import type { ResultRelation } from './summary-items.ts';

/** The summary of the extern function `native`, read off its declaration (design.md §6.4). */
export function nativeSummary(
  checker: Pick<
    CheckerContext,
    'parametersOf' | 'keepsOf' | 'resultOf' | 'externHeldOf' | 'wellKnownType'
  >,
  native: FunctionDeclaration,
): Summary {
  const parameters = checker.parametersOf(native);
  const parameter = (index: number): Input => ({ kind: 'parameter', index });
  const kept = checker.keepsOf(native);
  const awaited = awaitedOf(checker, checker.resultOf(native))?.value;
  const holding =
    awaited === undefined
      ? []
      : parameters.flatMap(({ type }, index) =>
          holdsDirectly(checker, type, awaited) ? [parameter(index)] : [],
        );
  const anyOf = (relations: readonly ResultRelation['relation'][]) =>
    parameters.flatMap((_, index) =>
      relations.map((relation) => ({ input: parameter(index), relation })),
    );
  return summaryOf({
    ...emptySummary,
    observesHeap: true,
    reassigns: parameters.flatMap((slot, index) =>
      slot.passing.kind === 'reference' ? [parameter(index)] : [],
    ),
    effects: kept.flatMap(({ holder, kept: values }) =>
      values.map((value) => ({
        from: parameter(holder),
        to: parameter(value),
        inside: false,
      })),
    ),
    requirements: kept.flatMap(({ holder, kept: values }) => {
      const holderType = parameters[holder]?.type;
      return holderType === undefined
        ? []
        : values.map((value) => ({
            kind: 'reach' as const,
            origin: 'write' as const,
            holder: parameter(holder),
            value: parameter(value),
            holderType,
            valueType: parameters[value]?.type,
            lands:
              parameters[holder]?.passing.kind === 'reference'
                ? ('place' as const)
                : ('behind' as const),
          }));
    }),
    result: { relations: nativeResult(checker, native), reachesItself: false },
    gives: {
      relations: awaited === undefined ? [] : givesOf(holding, anyOf(['aliases', 'reachedBy'])),
      reachesItself: false,
    },
  });
}

/**
 * How a native's result relates to its arguments: a new handle holding them, or a value made of
 * their parts and of what their cells hold; and what any watching handle may give, where its
 * handles watch a type it gives.
 */
function nativeResult(
  checker: Pick<CheckerContext, 'parametersOf' | 'resultOf' | 'externHeldOf'>,
  native: FunctionDeclaration,
): readonly ResultRelation[] {
  const parameters = checker.parametersOf(native);
  const result = checker.resultOf(native);
  const relations = (index: number, kinds: readonly ResultRelation['relation'][]) =>
    kinds.map((relation) => ({ input: { kind: 'parameter', index } as const, relation }));
  return [
    ...parameters.flatMap(({ type }, index) => {
      if (isHandleType(result)) {
        return relations(index, ['reaches']);
      }
      return relations(index, isValueType(type) ? ['aliases'] : ['aliases', 'reachedBy']);
    }),
    ...(parameters.some(({ type }) => watchesIn(checker, type, result))
      ? [{ input: { kind: 'watched' } as const, relation: 'aliases' as const }]
      : []),
  ];
}

/** What a native's future settles with: what the handles `holding` hold, else anything. */
function givesOf(
  holding: readonly Input[],
  anything: readonly ResultRelation[],
): readonly ResultRelation[] {
  return holding.length > 0
    ? holding.map((input) => ({ input, relation: 'reachedBy' as const }))
    : anything;
}

/** Whether values of `type` are values of a nominal type, never handles: a collection, a struct. */
function isValueType(type: Type): boolean {
  return type.kind === 'nominal' && !isHandleType(type);
}

/** Whether a handle of `type` holds values of `value` directly, by its `@Holds` or arguments. */
function holdsDirectly(
  checker: Pick<CheckerContext, 'externHeldOf'>,
  type: Type,
  value: Type,
): boolean {
  return (
    type.kind === 'nominal' &&
    type.entity.declaration.kind === 'ExternStructDeclaration' &&
    checker.externHeldOf(type).some((held) => sameNormalFormSpelled(held, value))
  );
}

/**
 * The summary of a fields function with no body of its own (§5.2, §11.3): the value it gives holds
 * every field it is given, directly, or, a shared struct's, behind the new handle it is (§5.4).
 */
export function constructorSummary(
  checker: Pick<CheckerContext, 'parametersOf' | 'resultOf'>,
  fields: FunctionDeclaration,
): Summary {
  const relation = isHandleType(checker.resultOf(fields)) ? 'reaches' : 'aliases';
  return summaryOf({
    ...emptySummary,
    result: {
      relations: checker.parametersOf(fields).map((_, index) => ({
        input: { kind: 'parameter', index },
        relation,
      })),
      reachesItself: false,
    },
  });
}

/**
 * Whether a handle of `type` watches a type argument `result` names: an argument its `@Holds`
 * leaves out, which a native given the handle may give back any value of (`deref`).
 */
function watchesIn(
  checker: Pick<CheckerContext, 'externHeldOf'>,
  type: Type,
  result: Type,
): boolean {
  if (type.kind !== 'nominal' || type.entity.declaration.kind !== 'ExternStructDeclaration') {
    return false;
  }
  const held = checker.externHeldOf(type);
  return type.arguments.some(
    (argument) => !held.some((each) => mentions(each, argument)) && mentions(result, argument),
  );
}

/** Whether `type` is `part` or holds it among its parts, as spelled. */
function mentions(type: Type, part: Type): boolean {
  return (
    sameNormalFormSpelled(type, part) || typeChildren(type).some((child) => mentions(child, part))
  );
}
