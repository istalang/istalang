/**
 * What a function does to what reaches what, over its inputs (design.md §5.3): the summary a call
 * site applies instead of the callee's body, so the analysis never clones heaps per instantiation.
 *
 * - Inputs name parameters, captures, globals and invocation results without depending on a body's
 *   positions. An edit that preserves the summary lets callers keep their earlier analyses (§8).
 * - An effect makes `from` reach `to`, or only what `to` reaches (`inside`). A self-effect can
 *   connect the input's parts. Reassignments name storage that may have a different value even
 *   if no new pair of inputs came to reach each other.
 * - Requirements exclude a value already reaching the holder it will be written into. The holder
 *   type at the instantiation determines whether a disposable is involved. `always` carries the
 *   holder types of writes that close a cycle for any arguments.
 * - Call reach includes what an async frame holds at any await and its result. The future's settled
 *   value has its own relations, independent of how long the frame lives. Leaks, unseen code and
 *   calls of supplied functions describe which inputs that code can reach. Heap observations can
 *   order a callback even without a write.
 * - A native's `@Keeps` supplies writes and requirements. Its handle result holds its arguments.
 *   A value result can take their parts and what argument handles hold, including what any
 *   watching handle can give (§6.3–4). Its future settles with what an argument directly holds
 *   of the awaited type, or with anything its arguments are or hold when none does.
 */

import { distinctItems, sameItems } from '../../../../../foundation/structures/equality.ts';
import { sameNormalFormSpelled } from '../../../types/parts/spellings.ts';
import type { AnyType, Type } from '../../../types/type/index.ts';
import { type Input, inputKey, sameInput } from '../input.ts';

export interface Effect {
  readonly from: Input;
  readonly to: Input;
  readonly inside: boolean;
}

/** How a call's result relates to one of its inputs. */
export interface ResultRelation {
  readonly input: Input;
  readonly relation: 'reaches' | 'reachedBy' | 'aliases' | 'shares';
}

/**
 * A value a call gives, its result or what a future it gives settles with: how it relates to each
 * of the call's inputs, what any watching handle may give among them, and whether its parts may
 * reach each other (a tuple of a handle and what it holds).
 */
export interface GivenValue {
  readonly relations: readonly ResultRelation[];
  readonly reachesItself: boolean;
}

/** A value related to no input: a call's fresh, or one that gives nothing a disposable. */
export const unrelatedValue: GivenValue = { relations: [], reachesItself: false };

/**
 * A pair that must not hold when the function is called: `value` may not reach or be what
 * `holder` holds (`reach`), since the body writes it there; or the two may share nothing
 * (`share`), since code the body runs unseen reaches one and the body relies on its not reaching
 * the other (unseen.ts).
 */
export interface Requirement {
  readonly kind: 'reach' | 'share';
  readonly holder: Input;
  readonly value: Input;
  readonly holderType: Type;
  /**
   * The type of what is written, which may be narrower than `value`'s: a pair its types can't
   * close is no cycle. Undefined where it has no recorded type: any value.
   */
  readonly valueType: Type | undefined;
  /**
   * Where the write lands when `holder` is a parameter taken by `&`: in the caller's place itself
   * (`r = v`, `xs.push(v)`), or behind a handle the value there holds (`r->next = v`). Any other
   * holder is a value whose handles the write lands behind.
   */
  readonly lands: 'place' | 'behind';
}

/**
 * A cycle a function's writes close whatever values its inputs are, for each instantiation to
 * decide (design.md §5.3): one only where a value of a type of `through` may reach or be a
 * `holder` (`reach`), or share with one (`share`), and a value of each of `sources`, what the
 * value written came from, may too; holding a disposable where `deciding` may reach one.
 */
export interface TypedCycle {
  readonly holder: Type;
  readonly through: readonly Type[];
  readonly sources: readonly Type[];
  readonly kind: Requirement['kind'];
  readonly deciding: Type;
}

/** `cycle`, each of its types mapped by `map`. */
export function mappedCycle(cycle: TypedCycle, map: (type: Type) => Type): TypedCycle {
  return {
    holder: map(cycle.holder),
    through: cycle.through.map(map),
    sources: cycle.sources.map(map),
    kind: cycle.kind,
    deciding: map(cycle.deciding),
  };
}

/** A value put into an `any`: the `any` type, and the value's own type. */
export interface Conversion {
  readonly to: AnyType;
  readonly member: Type;
}

export interface Summary {
  readonly effects: readonly Effect[];
  readonly result: GivenValue;
  /** What the future the call gives settles with. */
  readonly gives: GivenValue;
  readonly requirements: readonly Requirement[];
  readonly always: readonly TypedCycle[];
  readonly callReach: readonly Input[];
  readonly leaks: readonly Input[];
  readonly unseen: boolean;
  /** Whether observing or changing mutable state can order this call against a callback. */
  readonly observesHeap: boolean;
  /**
   * The function values among its inputs it calls: a caller giving one it made knows that code,
   * so calling those is no unseen code of its own (design.md §5.4).
   */
  readonly calls: readonly Input[];
  /** Storage the call can overwrite, even when the replacement adds no edge among inputs. */
  readonly reassigns: readonly Input[];
  /** The inputs the unseen code it runs may reach. */
  readonly access: readonly Input[];
  /**
   * What it puts into an `any` whose witnesses only its instantiation names: each call
   * instantiating it checks them, or lifts them to its own callers (dispatch.ts).
   */
  readonly conversions: readonly Conversion[];
}

/** What a function summed up so far, before anything is known: it does nothing. */
export const emptySummary: Summary = {
  effects: [],
  result: unrelatedValue,
  gives: unrelatedValue,
  requirements: [],
  always: [],
  callReach: [],
  leaks: [],
  unseen: false,
  observesHeap: false,
  calls: [],
  reassigns: [],
  access: [],
  conversions: [],
};

const sameEffect = (first: Effect, second: Effect) =>
  sameInput(first.from, second.from) &&
  sameInput(first.to, second.to) &&
  first.inside === second.inside;
const sameRelation = (first: ResultRelation, second: ResultRelation) =>
  sameInput(first.input, second.input) && first.relation === second.relation;
const sameCycle = (first: TypedCycle, second: TypedCycle) =>
  first.kind === second.kind &&
  sameNormalFormSpelled(first.holder, second.holder) &&
  sameNormalFormSpelled(first.deciding, second.deciding) &&
  sameItems(sameNormalFormSpelled)(first.through, second.through) &&
  sameItems(sameNormalFormSpelled)(first.sources, second.sources);
const sameRequirement = (first: Requirement, second: Requirement) =>
  first.kind === second.kind &&
  first.lands === second.lands &&
  sameInput(first.holder, second.holder) &&
  sameInput(first.value, second.value) &&
  sameNormalFormSpelled(first.holderType, second.holderType) &&
  (first.valueType === undefined
    ? second.valueType === undefined
    : second.valueType !== undefined && sameNormalFormSpelled(first.valueType, second.valueType));

const sameConversion = (first: Conversion, second: Conversion) =>
  sameNormalFormSpelled(first.to, second.to) && sameNormalFormSpelled(first.member, second.member);

const sameEffects = sameItems(sameEffect);
const sameRelations = sameItems(sameRelation);
const sameCycles = sameItems(sameCycle);
const sameRequirements = sameItems(sameRequirement);
const sameInputs = sameItems<Input>(sameInput);

/** Whether two values a call gives say alike. */
export function sameValue(first: GivenValue, second: GivenValue): boolean {
  return (
    first.reachesItself === second.reachesItself && sameRelations(first.relations, second.relations)
  );
}

/**
 * `summary` with each list's repeats left out: the one form a summary is built in. Joining the
 * summaries of the many witnesses a call through `any` may run repeats most of what each says,
 * and every repeat would be applied again at every call.
 */
export function summaryOf(summary: Summary): Summary {
  const inputs = (list: readonly Input[]) => distinctItems(list, sameInput, inputKey);
  const value = ({ relations, reachesItself }: GivenValue): GivenValue => ({
    relations: distinctItems(
      relations,
      sameRelation,
      (relation) => `${inputKey(relation.input)} ${relation.relation}`,
    ),
    reachesItself,
  });
  return {
    effects: distinctItems(
      summary.effects,
      sameEffect,
      (effect) => `${inputKey(effect.from)} ${inputKey(effect.to)} ${effect.inside}`,
    ),
    result: value(summary.result),
    gives: value(summary.gives),
    requirements: distinctItems(
      summary.requirements,
      sameRequirement,
      (requirement) =>
        `${requirement.kind} ${requirement.lands} ${inputKey(requirement.holder)} ${inputKey(requirement.value)}`,
    ),
    always: distinctItems(summary.always, sameCycle, (cycle) => cycle.kind),
    callReach: inputs(summary.callReach),
    leaks: inputs(summary.leaks),
    unseen: summary.unseen,
    observesHeap: summary.observesHeap,
    calls: inputs(summary.calls),
    reassigns: inputs(summary.reassigns),
    access: inputs(summary.access),
    conversions: distinctItems(summary.conversions, sameConversion, ({ to }) => to.kind),
  };
}

/** Whether two summaries say alike, so a caller's analysis may stop at an edit keeping it. */
export function sameSummary(first: Summary, second: Summary): boolean {
  return (
    first === second ||
    (first.unseen === second.unseen &&
      first.observesHeap === second.observesHeap &&
      sameInputs(first.calls, second.calls) &&
      sameInputs(first.reassigns, second.reassigns) &&
      sameInputs(first.access, second.access) &&
      sameEffects(first.effects, second.effects) &&
      sameValue(first.result, second.result) &&
      sameValue(first.gives, second.gives) &&
      sameRequirements(first.requirements, second.requirements) &&
      sameCycles(first.always, second.always) &&
      sameInputs(first.callReach, second.callReach) &&
      sameInputs(first.leaks, second.leaks) &&
      sameItems(sameConversion)(first.conversions, second.conversions))
  );
}
