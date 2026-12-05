/**
 * What trait bounds imply of one another (§8.2): a type meeting some meets another when it is one
 * of them, or Sendable implied by one requiring it of every type meeting it (`Encodable`,
 * `Decodable`), or Inert implied by Sendable, every sendable type being inert, or `DataKind<K>`
 * implied by Sendable where `K` holds `"simple"`, no sendable value holding a kind (proposal 8,
 * Rule 3); one `DataKind` implies another by `K`'s covariance alone (proposal 22, Rule 6), as any
 * trait's instantiations relate (`traitsImply`). Traits declare no supertraits, so this is all one
 * implies of another. Apart from sendability (derived/sendability.ts), which reads what a type
 * meets, so what reads what a type meets may ask it too.
 */

import {
  type WellKnownDeclaration,
  wellKnown,
} from '../../../../foundation/language/well-known/index.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { relatedAt } from '../algebra/questions.ts';
import { sameNormalForm, sameTraitBound } from '../identity/identity.ts';
import { type Answer, everyAnswer, someAnswer, yesAnswer } from '../type/answers.ts';
import { argumentVariance } from '../type/form-variance.ts';
import { simpleKind } from '../type/functions/code-kinds.ts';
import { inertSend, plainSend, sendableSend } from '../type/functions/function-qualifiers.ts';
import type { AnyType, TraitBound, Type } from '../type/index.ts';
import { membersOf } from '../type/index.ts';
import { sendabilityOrder } from '../type/mark-orders.ts';
import { isWellKnownTrait } from '../type/well-known.ts';

/**
 * Whether a type meeting every one of `given` meets `needed` too, whatever the type: `needed` is
 * one of them, or it is Sendable, Inert or a `DataKind` and they imply it.
 */
function traitBoundsImply(
  checker: CheckerContext,
  given: readonly TraitBound[],
  needed: TraitBound,
): boolean {
  if (given.some((each) => sameTraitBound(each, needed))) {
    return true;
  }
  const marked = markedSendability(checker, needed);
  if (marked !== undefined) {
    return sendabilityOrder.below(impliedSendability(checker, given), marked, sameNormalForm);
  }
  const wanted = marksOf(checker, needed);
  return (
    (wanted?.some((mark) => sameNormalForm(mark, simpleKind)) ?? false) &&
    meetsOneOf(checker, given, sendableTraits)
  );
}

/**
 * Whether a type meeting every one of `given` meets `needed` too (`TypeRules.traitImplies`): as
 * `traitBoundsImply` says, or by meeting one of `given` of `needed`'s trait whose instantiation the
 * trait's variance puts inside `needed`'s, as `any(Source<Int>)` is inside `any(Source<Int?>)`
 * (proposal 21, Rule 6).
 */
export function traitsImply(
  checker: CheckerContext,
  given: readonly TraitBound[],
  needed: TraitBound,
): Answer {
  if (traitBoundsImply(checker, given, needed) || witnessedForAll(checker, given, needed)) {
    return yesAnswer;
  }
  const { typeRules } = checker;
  const variances = typeRules.varianceOf(needed.trait);
  return someAnswer(
    given.filter((each) => each.trait === needed.trait),
    (each) =>
      everyAnswer(each.arguments.entries(), ([index, argument]) =>
        relatedAt(
          argumentVariance(variances[index]),
          argument,
          needed.arguments[index] ?? argument,
          typeRules,
        ),
      ),
  );
}

/**
 * Whether a witness of `needed` serves every type meeting `given`, a generic one bounded by them
 * (`fn link<T: SubTrait>(self: T)`), so a value of `any(given)` meets `needed` as conformance
 * finds it (§8.2). The `any` type is asked of, never built: no type holds it.
 */
function witnessedForAll(
  checker: CheckerContext,
  given: readonly TraitBound[],
  needed: TraitBound,
): boolean {
  const meetingGiven: AnyType = { kind: 'any', traitBounds: given };
  return checker.fitting.metInstantiation(meetingGiven, needed).kind !== 'none';
}

/** The least `Send` a type meeting `given` lets a function capturing it be, by them alone. */
export function impliedSendability(checker: CheckerContext, given: readonly TraitBound[]): Type {
  if (meetsOneOf(checker, given, sendableTraits)) {
    return sendableSend;
  }
  return meetsOneOf(checker, given, [wellKnown.inert]) ? inertSend : plainSend;
}

/** The `Send` a marker trait, Sendable or Inert, means where `traitBound` names one. */
function markedSendability(checker: CheckerContext, traitBound: TraitBound): Type | undefined {
  if (isWellKnownTrait(checker, traitBound.trait, wellKnown.sendable)) {
    return sendableSend;
  }
  return isWellKnownTrait(checker, traitBound.trait, wellKnown.inert) ? inertSend : undefined;
}

/** Whether one of `given` is one of `traits`. */
function meetsOneOf(
  checker: CheckerContext,
  given: readonly TraitBound[],
  traits: readonly WellKnownDeclaration[],
): boolean {
  return given.some(({ trait }) => traits.some((each) => isWellKnownTrait(checker, trait, each)));
}

/**
 * The marks a type meeting `given` may be of: those every bound on its kind allows, Sendable
 * allowing `"simple"` alone and each `DataKind` its own; undefined where none bounds its kind.
 */
export function marksAllowedBy(
  checker: CheckerContext,
  given: readonly TraitBound[],
): readonly Type[] | undefined {
  const sendable = meetsOneOf(checker, given, sendableTraits) ? [[simpleKind]] : [];
  return marksInEvery([
    ...sendable,
    ...given.flatMap((each) => {
      const marks = marksOf(checker, each);
      return marks === undefined ? [] : [marks];
    }),
  ]);
}

/** The marks every one of `bounds` allows, each bound a list of marks; undefined for no bound. */
function marksInEvery(bounds: readonly (readonly Type[])[]): readonly Type[] | undefined {
  const [first, ...rest] = bounds;
  const inEvery = (mark: Type) =>
    rest.every((marks) => marks.some((each) => sameNormalForm(each, mark)));
  return first?.filter(inEvery);
}

/**
 * The marks of `traitBound`'s argument where it is `DataKind<K>`, `K`'s members; else undefined.
 */
function marksOf(checker: CheckerContext, traitBound: TraitBound): readonly Type[] | undefined {
  const [marks] = traitBound.arguments;
  return marks !== undefined && isWellKnownTrait(checker, traitBound.trait, wellKnown.dataKind)
    ? membersOf(marks)
    : undefined;
}

/**
 * The traits a type parameter may be constrained by to be sendable: Sendable, and those that imply
 * it, which require it of every type meeting them
 * (resolution/conformance/derived/derived-traits.ts).
 */
const sendableTraits: readonly WellKnownDeclaration[] = [
  wellKnown.sendable,
  wellKnown.encodable,
  wellKnown.decodable,
];
