/**
 * How a given type relates to a declared one as it is, while inferring (§8.1): what fitting asks
 * at each place a value may fit without a conversion (types/fitting/fit/, `exact`), so the
 * conversions around it stay fitting's own and compose as they do for any value.
 *
 * - A variable expected is bounded below by what is found, one found is bounded above by what is
 *   expected, and two related hand each other their bounds (../../infer.ts,
 *   system/bounding/bounds/index.ts).
 * - A union found holding variables puts each member where the expected type is: into a union,
 *   what its members without variables don't take (`fromUnionHolding`), so `T?` expected to be an
 *   `Int?` bounds `T` by `Int`. Into a union holding variables, what its other
 *   members don't take goes to the member with them (`intoUnionHolding`); a value holding variables
 *   into a union without goes to the one member that takes it (`intoOneMember`).
 * - A type built of others relates part by part as its variance says (fit/parts.ts), each part
 *   fitted as any value is, the error type and `Never` bounding nothing, `Never` noted where it is
 *   given as a variable. A function type ending in a pack takes the parameters past its fixed ones
 *   as they are, its mark and sendability by their orders (fit/parts.ts). An `any` type relates
 *   only as the very same type (equal.ts), as it is; into one expected, a value converts, as below.
 * - A value converted into an `any` type holding variables, or a value holding them converted into
 *   one, relates through the one instantiation of each trait its type may meet (`convertsIntoAny`),
 *   each argument as the trait's variance says, as fitting meets it (§8.2): a `LayoutView<Sc>`
 *   into `any(View<S>)` bounds `S` by `Sc` where `View` takes it, and a witness declared for one
 *   instantiation (`Box<Scope>`) makes the value that one. Several relating give nothing, not yet
 *   decided (Rule 2), judged once the variables settle; none is no conversion.
 * - A type standing for what its parameters make it tells nothing while one is to be found. A meet
 *   or a difference over one relates as its parts holding one would, on either side
 *   (through-parts.ts, §4.2): `1` given for a `T & Int` gives `T` an `Int`; the value is fitted
 *   once the variables settle.
 *   One over the enclosing body's parameters alone is what it is now: expected, only itself takes
 *   it; given, a meet is a value of each part and relates as the one part relating, a difference as
 *   its left side (Rule 6), so `v: U & (Int, Int)` given for a `(T, Int)` bounds `T` by `Int`.
 * - An open type given relates as the type its bounds put it below, its values being that type's
 *   (proposal 22 Rule 3): an `a: A` under `A: Array<Int>` given for an `Array<T>` bounds `T` by `Int`.
 */

import { unionOf } from '../../../algebra/index.ts';
import { openTypeBoundOf } from '../../../conditions/reading/open-bounds.ts';
import { fitsAsIs } from '../../../fitting/as-is.ts';
import { entersAny } from '../../../fitting/fit/conversions/any-entry.ts';
import type { Fitting } from '../../../fitting/fit/index.ts';
import { type Advise, adviseTupleLiterals } from '../../../fitting/fit/literal-advice.ts';
import { pairedTraitBound } from '../../../fitting/fit/paired-parts.ts';
import { fitsByParts, type PartsRelation, pairsFit } from '../../../fitting/fit/parts.ts';
import type { ProposedInstantiation } from '../../../fitting/met-instantiation.ts';
import { sameNormalForm } from '../../../identity/identity.ts';
import type { UnfoldingPairs } from '../../../identity/unfolding-pairs.ts';
import { reducesOnceKnown } from '../../../parts/knowing.ts';
import { traitBoundOn } from '../../../parts/substitution.ts';
import { openKeysIn } from '../../../parts/type-parts.ts';
import { partitionMembers, remainingMembers } from '../../../parts/union-partition.ts';
import {
  type Answer,
  answerFor,
  budgetReadingOf,
  everyAnswer,
  mayHold,
  noAnswer,
  pendingAnswer,
  yesAnswer,
} from '../../../type/answers.ts';
import { argumentVariance } from '../../../type/form-variance.ts';
import type {
  AnyType,
  DifferenceType,
  MeetType,
  OpenKey,
  Type,
  UnionType,
} from '../../../type/index.ts';
import type { QualifierOrder } from '../../../type/mark-orders.ts';
import { isPrimitive } from '../../../type/primitives.ts';
import { givesNothing } from './equal.ts';
import { relatedThroughParts, waitsOnFinding } from './through-parts.ts';

/** What relating types asks of the inference it serves. */
export interface Relating {
  readonly fitting: Fitting;
  readonly unfolding: UnfoldingPairs;
  readonly isUnknown: (parameter: OpenKey) => boolean;
  readonly bindLower: (parameter: OpenKey, type: Type) => boolean;
  readonly bindUpper: (parameter: OpenKey, type: Type) => boolean;
  /**
   * Bounds `lower` by `upper`, both variables: each takes the other's bounds
   * (system/bounding/bounds/index.ts).
   */
  readonly bindBetween: (lower: OpenKey, upper: OpenKey) => boolean;
  /** Whether `declared` and `given` are the very same type, bounding variables equal. */
  readonly equal: (declared: Type, given: Type) => boolean;
  /** Whether a value of `found` fits `expected`, as any value fits, undoing what a failure bound. */
  readonly constrain: (found: Type, expected: Type) => boolean;
  /** Whether `probe` holds, undoing what it bound either way. */
  readonly trial: (probe: () => boolean) => boolean;
  /** Notes the variables `declared` mentions, the error type given where it stands. */
  readonly meetError: (declared: Type) => void;
  readonly noteNever: (parameter: OpenKey) => void;
  /** Advises a literal held open (types/fitting/fit/literal-advice.ts). */
  readonly advise?: Advise | undefined;
}

/**
 * Whether a value of `found` fits `expected` as it is, as the banner says: not yet where it depends
 * on what a variable settles to (Rule 2), so it gives nothing now and is fitted again once it has.
 */
export function relatedAsIs(expected: Type, found: Type, relating: Relating): Answer {
  if (found.kind === 'error') {
    relating.meetError(expected);
    return yesAnswer;
  }
  if (expected.kind === 'error') {
    return yesAnswer;
  }
  if (givesNothing(expected)) {
    // Inference never looks through an associated type, but a variable found where one is
    // expected, as a result's where its expected type names one, is bounded by it whole.
    const foundVariable = variableOf(found, relating);
    if (foundVariable === undefined) {
      return pendingAnswer;
    }
    return answerFor(relating.bindUpper(foundVariable, expected));
  }
  const atVariables = relatedAtVariables(expected, found, relating);
  if (atVariables !== undefined) {
    return atVariables;
  }
  if (!(mentionsVariable(expected, relating) || mentionsVariable(found, relating))) {
    return answerFor(fitsAsIs(found, expected, relating.fitting));
  }
  if (found.kind === 'union' && mentionsVariable(found, relating)) {
    return answerFor(
      expected.kind === 'union'
        ? fromUnionHolding(expected, found, relating)
        : found.members.every((member) => relating.constrain(member, expected)),
    );
  }
  if (expected.kind === 'union') {
    return mentionsVariable(expected, relating)
      ? answerFor(intoUnionHolding(expected, found, relating))
      : intoOneMember(expected, found, relating);
  }
  return relatedByParts(expected, found, relating);
}

/**
 * Bounds the variable either side is, both where both are; undefined where neither is one, for
 * the types to be related otherwise.
 */
function boundVariables(expected: Type, found: Type, relating: Relating): boolean | undefined {
  const expectedVariable = variableOf(expected, relating);
  const foundVariable = variableOf(found, relating);
  if (expectedVariable !== undefined && foundVariable !== undefined) {
    return relating.bindBetween(foundVariable, expectedVariable);
  }
  if (expectedVariable !== undefined) {
    return relating.bindLower(expectedVariable, found);
  }
  return foundVariable === undefined ? undefined : relating.bindUpper(foundVariable, expected);
}

/**
 * Whether `lower` is at or below `upper` by `order` (types/type/mark-orders.ts), a function's mark
 * or sendability, as `relatedAsIs` relates: the variable either is bounded by the other, directed
 * as the order is, so `"simple"` given where `M` is expected bounds it below; its bounds agree by
 * its order (system/bounding/bounds/index.ts). The bottom given where a variable stands that can't
 * be it bounds nothing, being below whatever it stands for: a sync function where an async one of
 * `K` is expected. Such a variable given where the bottom is expected fits nothing it may stand
 * for.
 */
export function orderedAsIs(
  order: QualifierOrder,
  lower: Type,
  upper: Type,
  relating: Relating,
): boolean {
  const cannotBeBottom = (variable: OpenKey | undefined) =>
    variable !== undefined && relating.fitting.qualifierOf(variable)?.mayBeBottom === false;
  if (sameNormalForm(lower, order.bottom) && cannotBeBottom(variableOf(upper, relating))) {
    return true;
  }
  // Nothing such a variable stands for is at or below the bottom: a `K` value where only a simple
  // one is taken is a misfit, not a `K` settled to the bottom.
  if (sameNormalForm(upper, order.bottom) && cannotBeBottom(variableOf(lower, relating))) {
    return false;
  }
  return boundVariables(upper, lower, relating) ?? order.below(lower, upper, sameNormalForm);
}

/** Whether `type` mentions a variable of the call's. */
function mentionsVariable(type: Type, relating: Relating): boolean {
  return openKeysIn(type).some(relating.isUnknown);
}

/** The variable `type` is, if it is one of the call's. */
function variableOf(type: Type, relating: Relating): OpenKey | undefined {
  return type.kind === 'variable' && relating.isUnknown(type.variable) ? type.variable : undefined;
}

/**
 * A value of `found` into a union holding variables (§4.2, §8.1): a union's members written without
 * a variable take theirs among `found`'s, and its one member with variables takes what is left, as
 * one union: `Contact?` given for a `T?` gives `T` a `Contact`. Several members with variables take
 * what is left member by member, in the order written. A value of no union is fitting's to put into
 * a member, those without variables first.
 */
function intoUnionHolding(expected: UnionType, found: Type, relating: Relating): boolean {
  if (found.kind !== 'union') {
    return false;
  }
  const { open, fixed } = partitionMembers(expected.members, relating.isUnknown);
  const left = remainingMembers(found.members, fixed);
  if (left.length === 0) {
    return true;
  }
  const [only] = open;
  if (open.length === 1 && only !== undefined) {
    return relating.constrain(unionOf(left, relating.fitting), only);
  }
  return (
    open.length === left.length &&
    open.every((member, index) => {
      const other = left[index];
      return other !== undefined && relating.constrain(other, member);
    })
  );
}

/**
 * A union holding variables into a union (§8.1), as a call's result `T?` goes into an expected
 * `Int?`: its members without variables go where they go, taking their own members of `expected`,
 * and its members with variables go into what is left, so `T` is bounded by `Int`, never `Int?`.
 */
function fromUnionHolding(expected: UnionType, found: UnionType, relating: Relating): boolean {
  const { open, fixed } = partitionMembers(found.members, relating.isUnknown);
  if (!fixed.every((member) => relating.constrain(member, expected))) {
    return false;
  }
  const left = remainingMembers(expected.members, fixed);
  const rest = left.length === 0 ? expected : unionOf(left, relating.fitting);
  return open.every((member) => relating.constrain(member, rest));
}

/**
 * A value of `found`, holding variables, into a union without any (§8.1): bounded by the one member
 * it can go into; going into several, it gives nothing, not yet decided, as an expected union
 * naming two instantiations of the result's type does (`Box<Int> | Box<String>`).
 */
function intoOneMember(expected: UnionType, found: Type, relating: Relating): Answer {
  return throughOne(expected.members, relating, (member) =>
    answerFor(relating.constrain(found, member)),
  );
}

/**
 * Relates through the one of `candidates` `relates` may hold for, each tried alone, leaving nothing
 * behind: none is no; several give nothing, not yet decided (Rule 2), judged once the variables
 * settle; the one is related for real.
 */
function throughOne<Candidate>(
  candidates: readonly Candidate[],
  relating: Relating,
  relates: (candidate: Candidate) => Answer,
): Answer {
  const reading = budgetReadingOf(relating.fitting);
  const taking = candidates.filter((each) => relating.trial(() => mayHold(relates(each), reading)));
  const [only, ...others] = taking;
  if (only === undefined) {
    return noAnswer;
  }
  return others.length > 0 ? pendingAnswer : relates(only);
}

/**
 * How the variable either side is relates, or the one a meet or a difference over it stands for,
 * before any union is split, so the meet relates exactly as its variable alone would
 * (through-parts.ts); undefined where neither side is either.
 */
function relatedAtVariables(expected: Type, found: Type, relating: Relating): Answer | undefined {
  const bound = boundVariables(expected, found, relating);
  return bound === undefined ? throughEitherParts(expected, found, relating) : answerFor(bound);
}

/**
 * How a meet or a difference over a variable being found relates, standing on one side only: as
 * its parts holding one would (through-parts.ts), a function's parameters relating the other way
 * round, so it may stand on either; undefined where neither side or both are one.
 */
function throughEitherParts(expected: Type, found: Type, relating: Relating): Answer | undefined {
  const { isUnknown } = relating;
  if (waitsOnFinding(expected, isUnknown) === waitsOnFinding(found, isUnknown)) {
    return undefined;
  }
  if (expected.kind === 'difference') {
    // What it takes out is known now though its left side waits, so its literals are advised.
    adviseTupleLiterals(found, expected.minus, {
      advise: relating.advise,
      rules: relating.fitting,
    });
  }
  return (
    relatedThroughParts(expected, isUnknown, (part) => relatedAsIs(part, found, relating)) ??
    relatedThroughParts(found, isUnknown, (part) => relatedAsIs(expected, part, relating))
  );
}

/** A type holding variables related part by part, or as the very same type where it must be. */
function relatedByParts(expected: Type, found: Type, relating: Relating): Answer {
  const expectedWaits = waitsOnFinding(expected, relating.isUnknown);
  const foundWaits = waitsOnFinding(found, relating.isUnknown);
  if (found.kind === 'union') {
    return answerFor(found.members.every((member) => relating.constrain(member, expected)));
  }
  if (expectedWaits || foundWaits) {
    // It reduces only once the variables it holds are found.
    return pendingAnswer;
  }
  if (!reducesOnceKnown(expected) && (found.kind === 'meet' || found.kind === 'difference')) {
    return relatedFromParts(expected, found, relating);
  }
  const bound = reducesOnceKnown(expected) ? undefined : openTypeBoundOf(found, relating.fitting);
  if (bound !== undefined) {
    // A value of an open type is a value of its bound (proposal 22 Rule 3).
    return relatedAsIs(expected, bound, relating);
  }
  if (reducesOnceKnown(expected) || reducesOnceKnown(found)) {
    // Over the enclosing body's parameters alone, as `S[K]` there, it is what it is now.
    return answerFor(sameNormalForm(expected, found));
  }
  if (expected.kind === 'any') {
    // Anything else converts, through what it may meet, by the traits' variance
    // (`convertsIntoAny`).
    return answerFor(sameNormalForm(expected, found));
  }
  if (found.kind === 'any') {
    return answerFor(relating.equal(expected, found));
  }
  return answerFor(fitsByParts(found, expected, partsRelation(relating)));
}

/**
 * A value of a meet or a difference decided now (Rule 6): a value of `A & B` is a value of each
 * part, so it relates as the one part relating does, each tried alone, so `U & (Int, Int)` given
 * for a `(T, Int)` bounds `T` by `Int`; several relating give nothing, not yet decided
 * (`throughOne`). A value of `A - P` relates as one of `A`. The type expected stays opaque.
 */
function relatedFromParts(
  expected: Type,
  found: MeetType | DifferenceType,
  relating: Relating,
): Answer {
  if (found.kind === 'difference') {
    return relatedAsIs(expected, found.of, relating);
  }
  return throughOne(found.parts, relating, (part) => relatedAsIs(expected, part, relating));
}

/** How a type built of others relates part by part, a part fitted as any value is. */
function partsRelation(relating: Relating): PartsRelation {
  return {
    varianceOf: relating.fitting.varianceOf,
    anonymousStructOf: relating.fitting.anonymousStructOf,
    awaitedOf: relating.fitting.awaitedOf,
    // `constrain` undoes what a failure bound, so a probe of it leaves nothing behind.
    attempt: (probe) => probe(),
    relating: relating.unfolding,
    same: relating.equal,
    ordered: (order, lower, upper) => orderedAsIs(order, lower, upper, relating),
    fits: (found, expected) => {
      if (found.kind === 'error') {
        relating.meetError(expected);
        return true;
      }
      if (isPrimitive(found, 'Never')) {
        if (expected.kind === 'variable' && relating.isUnknown(expected.variable)) {
          relating.noteNever(expected.variable);
        }
        return true;
      }
      return relating.constrain(found, expected);
    },
  };
}

/**
 * Whether a value of `found` converts into `declared`, an `any` type, as the banner says: as
 * fitting meets it where neither holds a variable; else through what `found` may meet, bounding
 * the variables, whatever earlier arguments have given them so far.
 */
export function convertsIntoAny(declared: AnyType, found: Type, relating: Relating): Answer {
  return mentionsVariable(declared, relating) || mentionsVariable(found, relating)
    ? relatedThroughProposed(declared, found, relating)
    : answerFor(entersAny(found, declared, relating.fitting));
}

/**
 * Whether a value of `found` converts into `target`, an `any` type, through the one instantiation
 * of each of its traits `found` may meet that relates to the trait's own, as its variance says,
 * `found` being the type that meets it so. Each is tried alone, leaving nothing behind; several
 * relating give nothing, as an expected union naming several instantiations does (`intoOneMember`),
 * and are judged once the variables settle; none is no conversion.
 */
function relatedThroughProposed(target: AnyType, found: Type, relating: Relating): Answer {
  if (found.kind === 'union') {
    return everyAnswer(found.members, (member) => relatedThroughProposed(target, member, relating));
  }
  const { fitting } = relating;
  return everyAnswer(target.constraints, (constraint) => {
    const variances = fitting.varianceOf(constraint.trait).map(argumentVariance);
    const sought = traitBoundOn(constraint, found, fitting);
    const relates = ({ self, constraint: met }: ProposedInstantiation) =>
      (sameNormalForm(self, found) || relating.equal(self, found)) &&
      pairsFit(
        pairedTraitBound(met, sought, () => variances),
        partsRelation(relating),
      );
    return throughOne(fitting.proposedInstantiations(found, constraint.trait), relating, (each) =>
      answerFor(relates(each)),
    );
  });
}
