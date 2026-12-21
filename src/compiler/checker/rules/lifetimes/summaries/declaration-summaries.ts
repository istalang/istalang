/**
 * Natives and fields constructors have no flow to analyze. Their declared parameter passing,
 * held types and result shapes determine the summary every caller reads, at each grain
 * (type-facts/reach.ts).
 *
 * - **At the `nodes` grain** (proposal 25B, rules 5 and 8) a native opens what it takes by `&` or as
 *   `mut`, may write the state of every handle it is given, and gives a result related to each
 *   argument by what the argument is: a part read through an unbounded node or a handle, a part of a
 *   value, or, where its declared result is `@UnboundedSize`, a fresh node over their parts. One
 *   claiming `@Takes` gives what it removed, moved out of its argument. One claiming `@Sends`
 *   (`spawn`, a context's call) sends each function given plainly to another instance as a copy
 *   (§17.1), keeping nothing of it; and a sendable handle, whose object lives outside every
 *   instance, gives back copies alone. A host extern (§17) opens,
 *   keeps and writes nothing, and gives a fresh result: the host gets copies and holds no value.
 */

import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { SignatureParameter } from '../../../check.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { isHostExtern } from '../../../surface/declared/host-externs.ts';
import { isCloneFunction } from '../../../surface/declared/language-functions.ts';
import { sameNormalFormSpelled } from '../../../types/parts/spellings.ts';
import { isHandleType } from '../../../types/properties/handles.ts';
import { argumentTaking } from '../../../types/type/functions/argument-taking.ts';
import { awaitedOf } from '../../../types/type/functions/futures.ts';
import { identityOf } from '../../../types/type/handle-declarations.ts';
import type { NominalType, Type } from '../../../types/type/index.ts';
import { typeChildren } from '../../../types/type/type-children.ts';
import type { Input } from '../input.ts';
import { isUnboundedSize, sends, summarizedByDeclaration, takes } from '../type-facts/externs.ts';
import { type Grain, nodesAreValues, reachesAnything, reachOf } from '../type-facts/reach.ts';
import { emptySummary, type Summary, summaryOf } from './summary.ts';
import type { Effect, Requirement, ResultRelation } from './summary-items.ts';

/**
 * What `clone` does at the `nodes` grain (proposal 25B, rule 2): its result is a holder of its own
 * of what it was given, sharing its nodes, never a part of it, so keeping it keeps no node of the
 * argument as the argument's holder (rule 4). Undefined for any other function, or grain: at the
 * `handles` grain its body says it gives its argument, whose handles it shares.
 */
export function clonedSummary(
  checker: Pick<DeclarationReader, 'languageFunctions'>,
  declaration: FunctionDeclaration,
  grain: Grain,
): Summary | undefined {
  return nodesAreValues(grain) && isCloneFunction(checker, declaration)
    ? summaryOf({
        ...emptySummary,
        result: givenValueOf([{ input: { kind: 'parameter', index: 0 }, relation: 'shares' }]),
      })
    : undefined;
}

/** What a summary read off a declaration reads of the checker. */
type DeclarationReader = CheckerContext;

/**
 * What a function without a body of its own to analyse does, at `grain`: a native's or `@Keeps`'s
 * declaration, a host extern's fixed summary, or a fields function's construction.
 */
export function bodilessSummary(
  checker: DeclarationReader,
  declaration: FunctionDeclaration,
  grain: Grain,
): Summary {
  return summarizedByDeclaration(checker, declaration)
    ? declaredByGrain[grain](checker, declaration)
    : constructorSummary(checker, declaration);
}

/** What a function's declaration says it does, at each grain (the banner). */
const declaredByGrain: Readonly<
  Record<Grain, (checker: DeclarationReader, native: FunctionDeclaration) => Summary>
> = {
  handles: (checker, native) => {
    const parameters = checker.parametersOf(native);
    const awaited = awaitedOf(checker, checker.resultOf(native))?.value;
    return nativeSummary(checker, native, {
      leaks: watchedParameters(checker, parameters, checker.resultOf(native)),
      requirements: keptRequirements(parameters, checker.keepsOf(native)),
      result: givenValueOf(handleResult(checker, native)),
      gives: givenValueOf(awaited === undefined ? [] : handleGives(checker, native, awaited)),
    });
  },
  nodes: (checker, native) => {
    if (isHostExtern(checker, native)) {
      return emptySummary;
    }
    const result = checker.resultOf(native);
    const awaited = awaitedOf(checker, result)?.value;
    const parameters = checker.parametersOf(native);
    return nativeSummary(checker, native, {
      ...nodeItems(parameters),
      leaks: watchedParameters(checker, parameters, result),
      effects: [
        ...keptEffects(checker.keepsOf(native)),
        ...escapingEffects(parameters, checker.keepsOf(native)),
      ],
      result: nodeValues(checker, native, result),
      gives: awaited === undefined ? givenValueOf([]) : nodeValues(checker, native, awaited),
    });
  },
};

/** A value related as `relations` say, reaching no part of itself. */
function givenValueOf(relations: readonly ResultRelation[]): Summary['result'] {
  return { relations, reachesItself: false };
}

/** The input a function's parameter `index` is. */
function parameter(index: number): Input {
  return { kind: 'parameter', index };
}

/**
 * The summary of the extern function `native`, read off its declaration (design.md §6.4), alike at
 * every grain but for what `own` says.
 */
function nativeSummary(
  checker: DeclarationReader,
  native: FunctionDeclaration,
  own: Partial<Summary>,
): Summary {
  const parameters = checker.parametersOf(native);
  return summaryOf({
    ...emptySummary,
    reassigns: parameters.flatMap((slot, index) =>
      slot.passing.kind === 'reference' ? [parameter(index)] : [],
    ),
    effects: keptEffects(checker.keepsOf(native)),
    ...own,
  });
}

/** The effects of what `kept` says each parameter keeps: behind the handle keeping it (§5.5). */
function keptEffects(kept: ReturnType<DeclarationReader['keepsOf']>): readonly Effect[] {
  return kept.flatMap(({ holder, kept: values }) =>
    values.map((value) => ({
      from: parameter(holder),
      to: parameter(value),
      inside: false,
      lands: 'behind',
      byTypes: false,
    })),
  );
}

/**
 * At the `nodes` grain, what a native keeps of each parameter it claims `esc` on that `kept` (its
 * `@Keeps`) doesn't place (proposal 25B, rule 4: the word says whether, `@Keeps` where): kept in
 * each handle and each place by `&` it is given, where it may put it: behind the handle, or behind
 * the collection a place holds, as its items.
 */
function escapingEffects(
  parameters: readonly SignatureParameter[],
  kept: ReturnType<DeclarationReader['keepsOf']>,
): readonly Effect[] {
  const placed = new Set(kept.flatMap(({ kept: values }) => values));
  const holders = parameters.flatMap(({ type, passing }, index) =>
    passing.kind === 'reference' || isHandleType(type) ? [index] : [],
  );
  return parameters.flatMap(({ passing }, value) =>
    argumentTaking(passing) === 'kept' && !placed.has(value)
      ? holders
          .filter((holder) => holder !== value)
          .map((holder) => ({
            from: { kind: 'parameter', index: holder } as const,
            to: { kind: 'parameter', index: value } as const,
            inside: false,
            lands: 'behind',
            byTypes: false,
          }))
      : [],
  );
}

/**
 * What a native's future settles with at the `handles` grain: what the handles holding `awaited`
 * hold, else anything its arguments are or hold.
 */
function handleGives(
  checker: DeclarationReader,
  native: FunctionDeclaration,
  awaited: Type,
): readonly ResultRelation[] {
  const parameters = checker.parametersOf(native);
  const holding = parameters.flatMap(({ type }, index) =>
    holdsDirectly(checker, type, awaited) ? [parameter(index)] : [],
  );
  const anything = parameters.flatMap((_, index) =>
    (['aliases', 'reachedBy'] as const).map((relation) => ({ input: parameter(index), relation })),
  );
  return givesOf(holding, anything);
}

/**
 * How a native's value of type `value`, its result or what its future settles with, relates to its
 * arguments at the `nodes` grain (the banner): nothing where it holds no node; a new handle
 * holding them; a fresh unbounded node, the native's own (`arrayOf`), holding behind it items read
 * through each unbounded argument, sharing with any other (`freshItems`); else as each argument's
 * type says (`nodeValueRelations`), moved out of it where the native claims `@Takes`; and what any
 * watching handle may give; none of a function it sends (`argumentRelations`).
 */
function nodeValues(checker: DeclarationReader, native: FunctionDeclaration, value: Type) {
  const isUnbounded = (type: NominalType) => isUnboundedSize(checker, type);
  if (!reachesAnything(reachOf(checker, value, { grain: 'nodes', isUnbounded }))) {
    return givenValueOf([]);
  }
  const moves = takes(checker, native);
  const parameters = checker.parametersOf(native);
  const watched = watchedValue(checker, parameters, value);
  if (value.kind === 'nominal' && isUnbounded(value)) {
    return { ...givenValueOf(watched), items: givenValueOf(freshItems(checker, parameters)) };
  }
  const relationsOf = isHandleType(value) ? reachedWhole : nodeValueRelations(checker);
  return givenValueOf([
    ...argumentRelations(parameters, relationsOf, sends(checker, native)).map(
      ({ input, relation }) => ({
        input,
        relation: moves && relation === 'reachedBy' ? ('movedFrom' as const) : relation,
      }),
    ),
    ...watched,
  ]);
}

/**
 * How the items of a fresh unbounded node a native gives relate to its arguments: read through
 * each unbounded one, whose items they may be, and sharing with any other, which they may hold.
 */
function freshItems(
  checker: DeclarationReader,
  parameters: readonly SignatureParameter[],
): readonly ResultRelation[] {
  return parameters.map(({ type }, index) => ({
    input: parameter(index),
    relation:
      type.kind === 'nominal' && isUnboundedSize(checker, type)
        ? ('reachedBy' as const)
        : ('shares' as const),
  }));
}

/** What any watching handle may give, where a handle an argument is watches a type `value` names. */
function watchedValue(
  checker: DeclarationReader,
  parameters: readonly SignatureParameter[],
  value: Type,
): readonly ResultRelation[] {
  return parameters.some(({ type }) => watchesIn(checker, type, value))
    ? [{ input: { kind: 'watched' }, relation: 'aliases' }]
    : [];
}

/** What a native writing what its `kept` say requires of its callers, at the `handles` grain. */
function keptRequirements(
  parameters: readonly SignatureParameter[],
  kept: ReturnType<DeclarationReader['keepsOf']>,
): readonly Requirement[] {
  return kept.flatMap(({ holder, kept: values }) => {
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
  });
}

/**
 * What a native opens and writes at the `nodes` grain: what it takes by `&` or as `mut`, and the
 * state of every handle it is given.
 */
function nodeItems(parameters: readonly SignatureParameter[]): Pick<Summary, 'opens' | 'writes'> {
  const items = parameters.map(({ type, passing }, index) => ({
    input: { kind: 'parameter', index } as const,
    type,
    opens: passing.kind === 'reference' || passing.mut,
  }));
  return {
    opens: items
      .filter(({ type, opens }) => opens && !isHandleType(type))
      .map(({ input, type }) => ({ input, type })),
    writes: items
      .filter(({ type }) => isHandleType(type))
      .map(({ input, type }) => ({ input, type })),
  };
}

/**
 * How a native's result relates to its arguments: a new handle holding them, or a value made of
 * their parts and of what their cells hold; and what any watching handle may give, where its
 * handles watch a type it gives.
 */
function handleResult(
  checker: DeclarationReader,
  native: FunctionDeclaration,
): readonly ResultRelation[] {
  const parameters = checker.parametersOf(native);
  const result = checker.resultOf(native);
  const relationsOf = isHandleType(result) ? reachedWhole : handleValueRelations;
  return [
    ...argumentRelations(parameters, relationsOf, sends(checker, native)),
    ...watchedValue(checker, parameters, result),
  ];
}

/** How a native's value result relates to an argument of `type`, at the `handles` grain. */
function handleValueRelations(type: Type): readonly ResultRelation['relation'][] {
  return isValueType(type) ? ['aliases'] : ['aliases', 'reachedBy'];
}

/**
 * How a native's value result, no unbounded node, relates to an argument of `type` at the `nodes`
 * grain (the banner): a part read through it where it is an unbounded node or a handle, a part of
 * it where it is another value, and either where its type isn't known yet.
 */
function nodeValueRelations(
  checker: DeclarationReader,
): (type: Type) => readonly ResultRelation['relation'][] {
  const unbounded = (type: Type) => type.kind === 'nominal' && isUnboundedSize(checker, type);
  return (type) => {
    const { kind } = type;
    if (unbounded(type) || isHandleType(type)) {
      return ['reachedBy'];
    }
    return kind === 'nominal' || kind === 'tuple' ? ['aliases'] : ['aliases', 'reachedBy'];
  };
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
function constructorSummary(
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
 * How a native's value relates to each argument, as `relationsOf` its type says; to none a function
 * it `sends` given plainly, which another instance gets a copy of (§17.1).
 */
function argumentRelations(
  parameters: readonly SignatureParameter[],
  relationsOf: (type: Type) => readonly ResultRelation['relation'][],
  sent: boolean,
): readonly ResultRelation[] {
  return parameters.flatMap(({ type, passing }, index) =>
    sent && type.kind === 'function' && argumentTaking(passing) === 'read'
      ? []
      : relationsOf(type).map((relation) => ({ input: parameter(index), relation })),
  );
}

/** A new handle a native gives reaches each argument whole. */
function reachedWhole(): readonly ResultRelation['relation'][] {
  return ['reaches'];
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
  return watchedBy(checker, type).some((argument) => mentions(result, argument));
}

/**
 * The type arguments a handle of `type` watches: those its `@Holds` leaves out (`watchesIn`). A
 * sendable handle's object lives outside every instance (`global`), so what it gives back crossed
 * as a copy (§17.1), and it watches none.
 */
function watchedBy(checker: Pick<CheckerContext, 'externHeldOf'>, type: Type): readonly Type[] {
  if (
    type.kind !== 'nominal' ||
    type.entity.declaration.kind !== 'ExternStructDeclaration' ||
    identityOf(type.entity.declaration) === 'global'
  ) {
    return [];
  }
  const held = checker.externHeldOf(type);
  return type.arguments.filter((argument) => !held.some((each) => mentions(each, argument)));
}

/**
 * The parameters a native's result watches whole (`WeakRef.from`): any code holding the handle may
 * get each back (`deref`), so the call hands it to code nobody sees.
 */
function watchedParameters(
  checker: Pick<CheckerContext, 'externHeldOf'>,
  parameters: readonly SignatureParameter[],
  result: Type,
): readonly Input[] {
  const watched = watchedBy(checker, result);
  return parameters.flatMap(({ type }, index) =>
    watched.some((argument) => sameNormalFormSpelled(type, argument)) ? [parameter(index)] : [],
  );
}

/** Whether `type` is `part` or holds it among its parts, as spelled. */
function mentions(type: Type, part: Type): boolean {
  return (
    sameNormalFormSpelled(type, part) || typeChildren(type).some((child) => mentions(child, part))
  );
}
