/**
 * Settling (§8.1): the type each parameter an inference is finding takes from its bounds
 * (system/bounding/bounds/index.ts), by one policy, in order:
 *
 * 1. an equality;
 * 2. inside the result only, the expected type's choice: an upper bound it gave that every lower
 *    bound fits, the parameter admits and every other upper bound takes, so a value is built at the
 *    type it goes to (`pair(1, 2)` as an `Array<Int?>` settles `Int?`). At the result's top, where
 *    the call's value converts, it has no say: `biggest(a, b)` as an `Int?` settles `Int`;
 * 3. the join of the lower bounds (types/fitting/join.ts), which every upper bound
 *    takes;
 * 4. an upper bound every lower bound fits and every other upper bound takes, a written union among
 *    them (`pick("draft", "sent")` as a `Status`); one its constraints refuse is still the only
 *    type left, so the refusal is reported rather than nothing inferred. Settling says which bound
 *    it chose and over which lower bounds (`ChosenAbove`), as Rule 4's literal hint reads it;
 * 5. its default;
 * 6. else nothing: the error type where it met one, a mistake reported already, `Never` where only
 *    it met one, and otherwise it can't be inferred.
 *
 * Bounds hold by their strength (../variable-bounds.ts `strengths`): where a parameter's bounds
 * leave it no type by 1–4, the weakest are set aside in turn, the expected type's advice, then
 * those its call's conditions give (condition-bounds.ts), so the call's value is judged against the
 * expected type, and the call against its conditions, as any is. A parameter's own condition
 * counts only beside another bound (`discounted`), so a call giving nothing still asks for its type
 * arguments. A parameter settled on an open type that fails one of its conditions settles on that
 * type's bound instead, where it takes it (bound-fallback.ts). A parameter whose bounds mention
 * another still to be found is settled after it, its bounds read with what is settled; those
 * mentioning each other are settled in the order declared.
 */

import { isWithin } from '../../conditions/implication.ts';
import type { TypedProducer } from '../../fitting/producer.ts';
import { sameNormalForm } from '../../identity/identity.ts';
import { type Substitution, substitute } from '../../parts/substitution.ts';
import { openKeysIn } from '../../parts/type-parts.ts';
import type { OpenKey, Type } from '../../type/index.ts';
import type { QualifierParameter } from '../../type/mark-orders.ts';
import { errorType } from '../../type/primitives.ts';
import type { TypeRules } from '../../type/type-rules.ts';
import {
  asLower,
  atLeast,
  type Bound,
  fixedBound,
  fromConsumer,
  isAdvice,
  isAnonymousStruct,
  type LowerBound,
  type Related,
  strengthOf,
  strengths,
  type VariableBounds,
} from '../variable-bounds.ts';
import type { CallVariables } from '../variables.ts';
import { aggregateGuides } from './aggregate-agreement.ts';
import { boundFallback } from './bound-fallback.ts';
import { discounted } from './condition-bounds.ts';
import { nextToSettle } from './settle-order.ts';
import { closedBounds, withRelatives } from './settled-bounds.ts';

/** What settling asks of the program for a parameter. */
export interface Settling {
  /** How this construct takes the join of its producers before checking what consumes it. */
  readonly widenJoin?: ((key: OpenKey, joined: Type) => Type) | undefined;
  /** Whether `type` may stand for `parameter`: its constraints met (§8.1). */
  readonly admits: (parameter: OpenKey, type: Type) => boolean;
  /** `parameter`'s default, with what is settled so far, if it has one. */
  readonly defaultOf: (parameter: OpenKey, settled: Substitution) => Type | undefined;
  /**
   * A type argument a constraint chooses witnesses for now, settled first where a local's uses
   * still decide it (proposal 21, Rule 2); as it is where not given.
   */
  readonly chosenNow?: ((type: Type) => Type) | undefined;
}

/**
 * How the variables of no call, or a construct with no type parameters, settle: by their bounds.
 */
export const settlesFreely: Settling = { admits: () => true, defaultOf: () => undefined };

/** What settling reads of an inference. */
export interface SettlingView {
  /** The type a fixed aggregate part already supplies, through its variable bounds. */
  readonly tentative: (type: Type) => Type | undefined;
  readonly rules: TypeRules;
  readonly boundsOf: (parameter: OpenKey) => VariableBounds;
  /** Whether `parameter` stands at the top of the result: the result itself, or a member of it. */
  readonly isAtTop: (parameter: OpenKey) => boolean;
  /** The call `parameter` is one of the variables of, which its bounds are read against. */
  readonly callOf: (parameter: OpenKey) => CallVariables | undefined;
  readonly fits: (producer: TypedProducer, expected: Type) => boolean;
  /**
   * What a variable standing for a mark or a sendability qualifies by: the order its bounds fit by
   * instead (types/type/mark-orders.ts), which `join` joins them by too, and whether it may be the
   * order's bottom.
   */
  readonly qualifierOf: (parameter: OpenKey) => QualifierParameter | undefined;
  /**
   * Whether `target`, a struct its fields give, takes a struct literal of `anonymousStruct` (§5.2).
   */
  readonly takesAnonymousStruct: (target: Type, anonymousStruct: Type) => boolean;
  readonly join: (
    parameter: OpenKey,
    lower: readonly LowerBound[],
    upper: readonly Bound[],
  ) => Type | undefined;
  /** What a parameter no bound settles falls back to: the error type or `Never` it met. */
  readonly fallbackOf: (parameter: OpenKey) => Type | undefined;
  /**
   * The parameters `parameter` is bounded below by, and those it bounds above
   * (system/bounding/bounds/index.ts).
   */
  readonly relatedOf: (parameter: OpenKey) => Related;
}

/** Rule 4's choice for a parameter: the upper bound it settled on, over the lower bounds it had. */
export interface ChosenAbove {
  readonly bound: Bound;
  readonly over: readonly LowerBound[];
}

/** What one parameter settled to, and Rule 4's choice where that rule settled it. */
export interface Settlement {
  readonly type: Type;
  readonly chosenAbove?: ChosenAbove | undefined;
}

/** What settling a system's parameters gave: each one's type, and Rule 4's choices. */
export interface Settlements {
  readonly settled: Map<OpenKey, Type>;
  readonly chosenAbove: ReadonlyMap<OpenKey, ChosenAbove>;
}

/**
 * `parameters` settled, `given` taken as it is; a parameter left out can't be inferred (rule 6).
 * A type given that mentions others of `parameters`, as a placeholder's (i2-scope.md §3), is taken
 * once they are settled, with what they settled to.
 */
export function settleAll(
  parameters: readonly OpenKey[],
  given: Substitution,
  view: SettlingView,
  settling: Settling,
): Settlements {
  const guides = aggregateGuides(parameters, view);
  const settled = new Map<OpenKey, Type>();
  const inSystem = new Set(parameters);
  const mentionsOthers = (type: Type) => openKeysIn(type).some((other) => inSystem.has(other));
  for (const parameter of parameters) {
    const type = given.get(parameter);
    if (type !== undefined && !mentionsOthers(type)) {
      settled.set(parameter, type);
    }
  }
  // What later variables' bounds read: the settled ones, and the error type for one that couldn't
  // be, so no variable is left in what another settles to; it alone stays out of `settled`.
  const closing = new Map(settled);
  const chosenAbove = new Map<OpenKey, ChosenAbove>();
  // In order, so ties go to the first.
  const pending = new Set(parameters.filter((parameter) => !settled.has(parameter)));
  for (let parameter = nextToSettle(pending, view, given); parameter !== undefined; ) {
    pending.delete(parameter);
    const taken = given.get(parameter);
    const settlement =
      taken === undefined
        ? settleOne(parameter, closing, view, { ...settling, numericGuide: guides.get(parameter) })
        : { type: substitute(taken, closing, view.rules) };
    const type = settlement?.type;
    if (settlement?.chosenAbove !== undefined) {
      chosenAbove.set(parameter, settlement.chosenAbove);
    }
    closing.set(parameter, type ?? errorType);
    if (type !== undefined) {
      settled.set(parameter, type);
    }
    parameter = nextToSettle(pending, view, given);
  }
  return { settled, chosenAbove };
}

/** What `parameter` settles to, its bounds read with `settled`; undefined when nothing. */
export function settleOne(
  parameter: OpenKey,
  settled: Substitution,
  general: SettlingView,
  settling: Settling & { readonly numericGuide?: Type | undefined },
): Settlement | undefined {
  const guide = settling.numericGuide;
  const view = viewFor(parameter, general);
  const related = discounted(
    withRelatives(closedBounds(parameter, settled, view), view.relatedOf(parameter), {
      settled,
      callOf: view.callOf,
    }),
  );
  // Items apart (../variable-bounds.ts) settle on what takes them where something does, judged
  // there after.
  const isTaken = related.equal !== undefined || related.upper.length > 0;
  const bounds = isTaken
    ? { ...related, lower: related.lower.filter(({ isApart }) => isApart !== true) }
    : related;
  const qualifier = view.qualifierOf(parameter);
  const least = qualifier?.order.settlesLeast === true ? qualifier : undefined;
  // An invariant result position fixes the mark the destination can hold. A covariant position
  // only bounds it above, so the mark still settles to the least allowed (§8.1, §9.2).
  // Rules 1 to 3, the numeric guide before the join.
  const byFirstRules = (of: VariableBounds) =>
    (of.equal === undefined || isAdvice(of.equal) ? undefined : of.equal.type) ??
    (view.isAtTop(parameter) ? undefined : expectedChoice(parameter, of, view, settling)) ??
    (guide !== undefined && agreesWith(guide, of, view) && settling.admits(parameter, guide)
      ? guide
      : undefined) ??
    lowerJoin(parameter, of, view, settling);
  const decide = (of: VariableBounds): Settlement | undefined => {
    const type =
      byFirstRules(of) ??
      (least === undefined
        ? undefined
        : leastAllowed(of, least, view, (each) => settling.admits(parameter, each)));
    const chosen = type === undefined && least === undefined ? upperChoice(of, view) : undefined;
    return chosen === undefined
      ? type && { type }
      : { type: chosen.type, chosenAbove: { bound: chosen, over: of.lower } };
  };
  let decided: Settlement | undefined;
  for (const strength of strengths) {
    decided ??= decide(atLeast(bounds, strength));
  }
  const required = atLeast(bounds, 'requirement');
  const admitted = (candidate: Type) =>
    settling.admits(parameter, candidate) && agreesWith(candidate, required, view);
  if (decided !== undefined) {
    const type = boundFallback(decided.type, admitted, view.rules);
    return type === decided.type ? decided : { type };
  }
  const type =
    settledBelow(parameter, bounds, view, settled) ??
    settling.defaultOf(parameter, settled) ??
    view.fallbackOf(parameter);
  return type && { type };
}

/**
 * What the variables `parameter` is related to from below settled to, joined, where that takes
 * every bound of its own: as what they settled to stands for the bounds they handed it, a branch's
 * result variable its producers', `[(k1, 1), (k2, 2)]`'s items' agreeing on `(String, Int)`.
 */
function settledBelow(
  parameter: OpenKey,
  bounds: VariableBounds,
  view: SettlingView,
  settled: Substitution,
): Type | undefined {
  const below = [...view.relatedOf(parameter).below.keys()].flatMap(
    (key) => settled.get(key) ?? [],
  );
  const lower = below.map((type) => asLower(fixedBound(type, undefined)));
  const joined = lower.length === 0 ? undefined : view.join(parameter, lower, bounds.upper);
  return joined !== undefined &&
    bounds.lower.every((bound) => view.fits(bound, joined)) &&
    bounds.upper.every(({ type }) => view.fits({ type: joined }, type))
    ? joined
    : undefined;
}

/**
 * Rule 2 alone for `parameter`, its bounds read with `settled`: what a postponed argument's result
 * is expected to be (constructs/expressions/postponed.ts); undefined at the result's top.
 */
export function expectedChoiceOf(
  parameter: OpenKey,
  settled: Substitution,
  view: SettlingView,
  settling: Settling,
): Type | undefined {
  if (view.isAtTop(parameter)) {
    return undefined;
  }
  const bounds = closedBounds(parameter, settled, view);
  return expectedChoice(parameter, bounds, viewFor(parameter, view), settling);
}

/** `view` as `parameter`'s bounds are read: fitting by its order where it has one. */
function viewFor(parameter: OpenKey, view: SettlingView): SettlingView {
  const order = view.qualifierOf(parameter)?.order;
  return order === undefined
    ? view
    : { ...view, fits: (found, expected) => order.below(found.type, expected, sameNormalForm) };
}

/**
 * The least member a mark variable with no lower bound may be below its upper bounds: its order's
 * bottom where it may be that, else what the expected type equates it to, as a function named as a
 * value has its mark fixed where it is used (proposal 8, Rule 3), else an upper bound the others
 * take, as `"ista"` is the only `K in Persistence` at most `"ista"`; undefined where none is.
 */
function leastAllowed(
  bounds: VariableBounds,
  { order, mayBeBottom }: QualifierParameter,
  view: SettlingView,
  admits: (type: Type) => boolean,
): Type | undefined {
  const candidates = [
    ...(mayBeBottom ? [order.bottom] : []),
    ...(bounds.equal === undefined ? [] : [bounds.equal.type]),
    ...bounds.upper.map(({ type }) => type).filter((type) => !sameNormalForm(type, order.bottom)),
  ];
  return candidates.find((candidate) => agreesWith(candidate, bounds, view) && admits(candidate));
}

/**
 * Rule 2: an upper bound of what consumes the variable's value, the expected type's or an
 * enclosing construct's, where it agrees with every other bound.
 */
function expectedChoice(
  parameter: OpenKey,
  bounds: VariableBounds,
  view: SettlingView,
  settling: Settling,
): Type | undefined {
  const upper = view.qualifierOf(parameter)?.order.settlesLeast === true ? [] : bounds.upper;
  const given = bounds.equal === undefined ? upper : [bounds.equal, ...upper];
  const call = view.callOf(parameter);
  return given
    .filter((bound) => fromConsumer(bound, call))
    .find(
      (candidate) =>
        agreesWith(candidate.type, bounds, view) && settling.admits(parameter, candidate.type),
    )?.type;
}

/** Rule 3: the lower bounds' join, where every upper bound takes it. */
function lowerJoin(
  parameter: OpenKey,
  { lower, upper }: VariableBounds,
  view: SettlingView,
  settling: Settling,
): Type | undefined {
  if (lower.length === 0) {
    return undefined;
  }
  const found = view.join(parameter, lower, upper);
  const joined =
    found === undefined ? undefined : (settling.widenJoin?.(parameter, found) ?? found);
  return joined !== undefined && upper.every((bound) => takes(bound, joined, view))
    ? joined
    : undefined;
}

/** Rule 4: an upper bound every other bound agrees with. */
function upperChoice(bounds: VariableBounds, view: SettlingView): Bound | undefined {
  return bounds.upper.find((candidate) => agreesWith(candidate.type, bounds, view));
}

/** Whether every lower bound fits `candidate`, and every upper bound takes it. */
function agreesWith(
  candidate: Type,
  { lower, upper }: VariableBounds,
  view: SettlingView,
): boolean {
  return (
    lower.every(
      (bound) =>
        view.fits(bound, candidate) ||
        (isAnonymousStruct(bound) && view.takesAnonymousStruct(candidate, bound.type)),
    ) && upper.every((bound) => takes(bound, candidate, view))
  );
}

/**
 * Whether the upper bound `bound` takes `candidate`: a condition's by inclusion, the relation the
 * condition is judged by once the call settles (proposal 22, Rule 3), so a declared struct given for
 * a struct type's `within` settles on the struct type and converts; any other's as a value fits it.
 */
function takes(bound: Bound, candidate: Type, view: SettlingView): boolean {
  return strengthOf(bound) === 'condition'
    ? isWithin(candidate, bound.type, view.rules)
    : view.fits({ type: candidate }, bound.type);
}

/** How each variable settles: as its call's parameter does, or freely (`settlesFreely`). */
export type SettlingOf = (variable: OpenKey) => Settling;
