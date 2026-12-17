/**
 * What trait bounds imply of one another (§8.2): a type meeting some meets another when it is one
 * of them, or Sendable implied by one requiring it of every type meeting it (`Encodable`,
 * `Decodable`), or Inert implied by Sendable, every sendable type being inert, or every
 * `DataKind<K>` implied by Sendable, no sendable value holding a kind (proposal 23, Rule 8); one
 * `DataKind` implies another by `K`'s covariance alone (proposal 22, Rule 6), as any trait's
 * instantiations relate (`traitsImply`). What a trait extends (§8.2) is no edge here: a condition
 * or an `any` type naming it holds its parts beside it, joined in where it is resolved
 * (constructs/declarations/conditions/head-clauses/extended-traits.ts), so being one of them covers
 * it. Apart from sendability (derived/sendability.ts), which reads what a type meets, so what reads
 * what a type meets may ask it too.
 */

import {
  type WellKnownDeclaration,
  wellKnown,
} from '../../../../foundation/language/well-known/index.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { meetOfAll } from '../algebra/index.ts';
import { relatedAt } from '../algebra/questions.ts';
import { isWithin } from '../conditions/implication.ts';
import { sameTraitBound } from '../identity/identity.ts';
import { type Answer, everyAnswer, someAnswer, yesAnswer } from '../type/answers.ts';
import { argumentVariance } from '../type/form-variance.ts';
import { simpleKind } from '../type/functions/code-kinds.ts';
import { sendableSend, sendType } from '../type/functions/function-qualifiers.ts';
import type { AnyType, TraitBound, Type } from '../type/index.ts';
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
    return isWithin(impliedSendability(checker, given), marked, checker.typeRules);
  }
  return marksOf(checker, needed) !== undefined && meetsOneOf(checker, given, sendableTraits);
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
  return sendType(
    checker.typeRules,
    meetsOneOf(checker, given, [wellKnown.inert]) ? 'inert' : 'plain',
  );
}

/** The `Send` a marker trait, Sendable or Inert, means where `traitBound` names one. */
function markedSendability(checker: CheckerContext, traitBound: TraitBound): Type | undefined {
  if (isWellKnownTrait(checker, traitBound.trait, wellKnown.sendable)) {
    return sendableSend;
  }
  return isWellKnownTrait(checker, traitBound.trait, wellKnown.inert)
    ? sendType(checker.typeRules, 'inert')
    : undefined;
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
 * The kinds a type meeting `given` may hold, simple data always allowed (proposal 23, Rule 8):
 * those every bound on its kind allows, Sendable allowing none and each `DataKind` its own;
 * undefined where none bounds its kind.
 */
export function marksAllowedBy(
  checker: CheckerContext,
  given: readonly TraitBound[],
): Type | undefined {
  const sendable = meetsOneOf(checker, given, sendableTraits) ? [simpleKind] : [];
  const bounds = [
    ...sendable,
    ...given.flatMap((each) => {
      const marks = marksOf(checker, each);
      return marks === undefined ? [] : [marks];
    }),
  ];
  return bounds.length === 0 ? undefined : meetOfAll(bounds, checker.typeRules);
}

/** `K` where `traitBound` is `DataKind<K>`; else undefined. */
function marksOf(checker: CheckerContext, traitBound: TraitBound): Type | undefined {
  const [marks] = traitBound.arguments;
  return marks !== undefined && isWellKnownTrait(checker, traitBound.trait, wellKnown.dataKind)
    ? marks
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
