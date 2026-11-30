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

import { compareOrdered } from '../../../../../foundation/language/values/order.ts';
import { sameItems } from '../../../../../foundation/structures/equality.ts';
import { typeKeys } from '../../../types/identity/type-keys.ts';
import type { AnyType, Type } from '../../../types/type/index.ts';
import { exactInputKey, type Input } from '../input.ts';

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

const spelled = typeKeys.spelledKey;
// Each key is equal exactly for items a summary tells alike: the one identity of an item, which the
// analysis collecting them dedupes by too.

/** The identity of an effect. */
export const effectKey = (effect: Effect) =>
  `${exactInputKey(effect.from)} ${exactInputKey(effect.to)} ${effect.inside}`;
/** The identity of a result's relation to an input. */
export const relationKey = (relation: ResultRelation) =>
  `${exactInputKey(relation.input)} ${relation.relation}`;
/** What two requirements alike but for the type of what is written share. */
export const requirementPlaceKey = (requirement: Requirement) =>
  [
    requirement.kind,
    requirement.lands,
    exactInputKey(requirement.holder),
    exactInputKey(requirement.value),
    spelled(requirement.holderType),
  ].join(' ');
const requirementKey = (requirement: Requirement) =>
  `${requirementPlaceKey(requirement)} ${requirement.valueType === undefined ? '' : spelled(requirement.valueType)}`;
/** The identity of a cycle an instantiation decides. */
export const cycleKey = (cycle: TypedCycle) =>
  [cycle.kind, spelled(cycle.holder), spelled(cycle.deciding)]
    .concat(cycle.through.map(spelled), '|', cycle.sources.map(spelled))
    .join(' ');
/** The identity of a conversion an instantiation names witnesses for. */
export const conversionKey = (conversion: Conversion) =>
  `${spelled(conversion.to)} ${spelled(conversion.member)}`;

/** `items` once each, in their keys' order: the one form a list of a summary takes. */
function canonical<Item>(items: readonly Item[], key: (item: Item) => string): readonly Item[] {
  const keyed = new Map(items.map((item) => [key(item), item] as const));
  return [...keyed.keys()].sort(compareOrdered).map((each) => keyed.get(each) as Item);
}

/** Whether two lists in their canonical form (`canonical`) hold alike items. */
const sameBy = <Item>(key: (item: Item) => string) =>
  sameItems<Item>((first, second) => key(first) === key(second));

const sameEffects = sameBy(effectKey);
const sameRelations = sameBy(relationKey);
const sameCycles = sameBy(cycleKey);
const sameRequirements = sameBy(requirementKey);
const sameConversions = sameBy(conversionKey);
const sameInputs = sameBy(exactInputKey);

/** Whether two values a call gives say alike. */
export function sameValue(first: GivenValue, second: GivenValue): boolean {
  return (
    first.reachesItself === second.reachesItself && sameRelations(first.relations, second.relations)
  );
}

/**
 * `summary` with each list once each item, in one order: the one form a summary is built in.
 * Joining the summaries of the many witnesses a call through `any` may run repeats most of what
 * each says, and every repeat would be applied again at every call; and a group's analysis stops
 * only once a round's summaries are its last's, which an order alone mustn't tell apart.
 */
export function summaryOf(summary: Summary): Summary {
  const inputs = (list: readonly Input[]) => canonical(list, exactInputKey);
  const value = ({ relations, reachesItself }: GivenValue): GivenValue => ({
    relations: canonical(relations, relationKey),
    reachesItself,
  });
  return {
    effects: canonical(summary.effects, effectKey),
    result: value(summary.result),
    gives: value(summary.gives),
    requirements: canonical(summary.requirements, requirementKey),
    always: canonical(summary.always, cycleKey),
    callReach: inputs(summary.callReach),
    leaks: inputs(summary.leaks),
    unseen: summary.unseen,
    observesHeap: summary.observesHeap,
    calls: inputs(summary.calls),
    reassigns: inputs(summary.reassigns),
    access: inputs(summary.access),
    conversions: canonical(summary.conversions, conversionKey),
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
      sameConversions(first.conversions, second.conversions))
  );
}
